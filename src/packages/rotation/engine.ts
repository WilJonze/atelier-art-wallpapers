import type { Artwork, CuratedCollectionId, FetchArtworksParams } from '../catalog';
import type {
  ApplyArtworkParams,
  RunDailyRotationResult,
  WallpaperActionFeedback,
} from '../wallpaper/controller';
import {
  createPersistence,
  MAX_HISTORY_ENTRIES,
  type KeyValueStore,
} from './lib/persistence';
import { pickDailyArtwork } from './lib/picker';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type AppliedWallpaperRecord,
  type DailyScheduleConfig,
  type FramingMode,
  type RotationCollectionId,
  type ScheduleStatus,
  type WallpaperTarget,
} from './lib/types';

export type { KeyValueStore };

export interface RotationCatalogPort {
  fetchArtworks(params: FetchArtworksParams): Promise<Artwork[]>;
  getCuratedHighlights(): Artwork[];
  getArtworkById(artworkId: string): Artwork | undefined;
}

export interface RotationWallpaperPort {
  isNativeWallpaperSupported(): boolean;
  applyArtworkWallpaper(params: ApplyArtworkParams): Promise<WallpaperActionFeedback>;
  syncRotationQueue(artworks: Artwork[]): Promise<boolean>;
  scheduleDailyRotation(config: DailyScheduleConfig): Promise<ScheduleStatus>;
  getRotationStatus(fallbackConfig?: DailyScheduleConfig): Promise<ScheduleStatus>;
  runDailyRotationNow(): Promise<RunDailyRotationResult | null>;
}

export interface RotationEngineDeps {
  catalog: RotationCatalogPort;
  kv: KeyValueStore;
  wallpaper: RotationWallpaperPort;
  now?: () => Date;
}

export interface ApplyWallpaperOverrides {
  target?: WallpaperTarget;
  framing?: FramingMode;
  showCaption?: boolean;
}

export interface RotationSnapshot {
  ready: boolean;
  nativeSupported: boolean;
  todayArtwork: Artwork;
  dailyPool: Artwork[];
  favorites: Artwork[];
  history: AppliedWallpaperRecord[];
  schedule: DailyScheduleConfig;
  scheduleStatus: ScheduleStatus;
  applying: boolean;
  refreshingDaily: boolean;
}

export interface RotationEngine {
  getSnapshot(): RotationSnapshot;
  subscribe(listener: () => void): () => void;
  bootstrap(): Promise<void>;
  findArtworkById(artworkId: string): Artwork | undefined;
  isFavorite(artworkId: string): boolean;
  toggleFavorite(artwork: Artwork): Promise<void>;
  setTodayArtwork(artwork: Artwork): Promise<void>;
  shuffleTodayArtwork(): Promise<void>;
  applyWallpaper(
    artwork: Artwork,
    overrides?: ApplyWallpaperOverrides
  ): Promise<WallpaperActionFeedback>;
  updateSchedule(patch: Partial<DailyScheduleConfig>): Promise<void>;
  runDailyRotationNow(): Promise<WallpaperActionFeedback>;
}

function createSerialQueue() {
  let chain: Promise<void> = Promise.resolve();
  return function enqueue(task: () => Promise<void>): Promise<void> {
    const next = chain.then(task);
    chain = next.catch(() => {});
    return next;
  };
}

function resolveCatalogCollection(collection: RotationCollectionId): CuratedCollectionId {
  return collection === 'favorites' ? 'masterpieces' : collection;
}

export function createRotationEngine(deps: RotationEngineDeps): RotationEngine {
  const { catalog, kv, wallpaper } = deps;
  const now = deps.now ?? (() => new Date());
  const persistence = createPersistence(kv);
  const initialHighlights = catalog.getCuratedHighlights();
  const nativeSupported = wallpaper.isNativeWallpaperSupported();

  const listeners = new Set<() => void>();
  const enqueueFavoritesWrite = createSerialQueue();
  const enqueueHistoryWrite = createSerialQueue();
  const enqueueScheduleWrite = createSerialQueue();

  let bootstrapPromise: Promise<void> | null = null;
  let todayEditGeneration = 0;
  let scheduleEditGeneration = 0;
  let favoritesEditGeneration = 0;
  let historyEditGeneration = 0;
  let poolIndex = 0;
  let poolCollection: CuratedCollectionId = 'masterpieces';

  let snapshot: RotationSnapshot = {
    ready: false,
    nativeSupported,
    todayArtwork: pickDailyArtwork(initialHighlights, [], now()) ?? initialHighlights[0],
    dailyPool: initialHighlights,
    favorites: [],
    history: [],
    schedule: { ...DEFAULT_SCHEDULE_CONFIG },
    scheduleStatus: {
      enabled: DEFAULT_SCHEDULE_CONFIG.enabled,
      nativeSupported,
      nextRunAt: null,
      lastRunAt: null,
      lastArtworkId: null,
      lastArtworkTitle: null,
      lastError: null,
    },
    applying: false,
    refreshingDaily: false,
  };

  function commit(patch: Partial<RotationSnapshot>): void {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  }

  function resolveRotationQueue(state: Pick<RotationSnapshot, 'schedule' | 'dailyPool' | 'favorites'> = snapshot): Artwork[] {
    return state.schedule.collection === 'favorites' && state.favorites.length > 0
      ? state.favorites
      : state.dailyPool;
  }

  async function syncQueue(
    state: Pick<RotationSnapshot, 'schedule' | 'dailyPool' | 'favorites'> = snapshot
  ): Promise<void> {
    await wallpaper.syncRotationQueue(resolveRotationQueue(state)).catch(() => false);
  }

  async function recordHistoryEntry(entry: AppliedWallpaperRecord): Promise<void> {
    historyEditGeneration += 1;
    const nextHistory = [
      entry,
      ...snapshot.history.filter((record) => record.artwork.id !== entry.artwork.id),
    ].slice(0, MAX_HISTORY_ENTRIES);
    commit({ history: nextHistory });
    await enqueueHistoryWrite(() => persistence.saveHistory(nextHistory));
  }

  async function commitDailyRotation(artwork: Artwork, appliedAt: string): Promise<void> {
    todayEditGeneration += 1;
    commit({ todayArtwork: artwork });
    await persistence.saveTodayArtwork(artwork, now());
    await recordHistoryEntry({
      artwork,
      appliedAt,
      target: snapshot.schedule.target,
      framing: snapshot.schedule.framing,
      source: 'daily_auto',
    });
  }

  async function tryReconcileNativeRun(
    status: ScheduleStatus,
    candidatePools: Artwork[][],
    startTodayGen: number
  ): Promise<boolean> {
    if (!status.lastArtworkId || !status.lastRunAt) return false;

    const latest = snapshot.history[0];
    if (latest && latest.appliedAt >= status.lastRunAt) {
      return false;
    }

    const alreadyRecorded = snapshot.history.some(
      (record) =>
        record.artwork.id === status.lastArtworkId &&
        record.appliedAt >= status.lastRunAt!
    );
    if (alreadyRecorded) return false;

    const matched = candidatePools
      .flat()
      .find((artwork) => artwork.id === status.lastArtworkId);
    if (!matched) return false;

    await recordHistoryEntry({
      artwork: matched,
      appliedAt: status.lastRunAt,
      target: snapshot.schedule.target,
      framing: snapshot.schedule.framing,
      source: 'daily_auto',
    });

    if (todayEditGeneration === startTodayGen) {
      commit({ todayArtwork: matched });
      await persistence.saveTodayArtwork(matched, now());
    }
    return true;
  }

  async function runBootstrap(): Promise<void> {
    const startTodayGen = todayEditGeneration;
    const startScheduleGen = scheduleEditGeneration;
    const startFavoritesGen = favoritesEditGeneration;
    const startHistoryGen = historyEditGeneration;
    const currentDate = now();

    const [storedFavs, storedHistory, storedSchedule, storedToday] =
      await Promise.all([
        persistence.loadFavorites(),
        persistence.loadHistory(),
        persistence.loadScheduleConfig(),
        persistence.loadTodayArtwork(currentDate),
      ]);

    const activeFavorites =
      favoritesEditGeneration === startFavoritesGen ? storedFavs : snapshot.favorites;
    const activeHistory =
      historyEditGeneration === startHistoryGen ? storedHistory : snapshot.history;
    const activeSchedule =
      scheduleEditGeneration === startScheduleGen ? storedSchedule : snapshot.schedule;

    const recentIds = activeHistory.map((record) => record.artwork.id);
    const initialPick =
      todayEditGeneration === startTodayGen
        ? (storedToday ??
          pickDailyArtwork(initialHighlights, recentIds, currentDate) ??
          initialHighlights[0])
        : snapshot.todayArtwork;

    commit({
      favorites: activeFavorites,
      history: activeHistory,
      schedule: activeSchedule,
      todayArtwork: initialPick,
    });

    const status = await wallpaper.getRotationStatus(activeSchedule);
    if (scheduleEditGeneration === startScheduleGen) {
      commit({ scheduleStatus: status, ready: true });
    } else {
      commit({ ready: true });
    }

    const reconciledEarly = await tryReconcileNativeRun(
      status,
      [snapshot.favorites, initialHighlights],
      startTodayGen
    );

    let hydrated = false;
    const targetCollection = resolveCatalogCollection(activeSchedule.collection);
    try {
      const fresh = await catalog.fetchArtworks({
        collection: targetCollection,
        preferPortrait: activeSchedule.preferPortrait,
        page: 1,
      });

      if (fresh.length > 0 && scheduleEditGeneration === startScheduleGen) {
        hydrated = true;
        poolCollection = targetCollection;
        commit({ dailyPool: fresh });

        const reconciledAfterHydration = reconciledEarly
          ? true
          : await tryReconcileNativeRun(
              status,
              [fresh, snapshot.favorites, initialHighlights],
              startTodayGen
            );

        if (
          !reconciledAfterHydration &&
          !storedToday &&
          todayEditGeneration === startTodayGen
        ) {
          const pick =
            pickDailyArtwork(fresh, recentIds, currentDate) ?? fresh[0];
          commit({ todayArtwork: pick });
          await persistence.saveTodayArtwork(pick, currentDate);
        }
      }
    } catch {
      // Offline: keep bundled Curated Highlights as active pool
    }

    // Ensure offline / empty-fetch launches still persist Today's Masterpiece for the day
    if (
      !hydrated &&
      !reconciledEarly &&
      !storedToday &&
      todayEditGeneration === startTodayGen
    ) {
      await persistence.saveTodayArtwork(snapshot.todayArtwork, currentDate);
    }

    if (scheduleEditGeneration === startScheduleGen) {
      await syncQueue();

      if (nativeSupported && snapshot.schedule.enabled) {
        const updatedStatus = await wallpaper
          .scheduleDailyRotation(snapshot.schedule)
          .catch(() => null);
        if (updatedStatus && scheduleEditGeneration === startScheduleGen) {
          commit({ scheduleStatus: updatedStatus });
        }
      }
    }
  }

  return {
    getSnapshot(): RotationSnapshot {
      return snapshot;
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    bootstrap(): Promise<void> {
      if (!bootstrapPromise) {
        bootstrapPromise = runBootstrap();
      }
      return bootstrapPromise;
    },

    findArtworkById(artworkId: string): Artwork | undefined {
      const trimmedId = artworkId.trim();
      if (!trimmedId) return undefined;

      if (snapshot.todayArtwork.id === trimmedId) {
        return snapshot.todayArtwork;
      }

      const inFavorites = snapshot.favorites.find((artwork) => artwork.id === trimmedId);
      if (inFavorites) return inFavorites;

      const inHistory = snapshot.history.find((record) => record.artwork.id === trimmedId);
      if (inHistory) return inHistory.artwork;

      const inQueue = snapshot.dailyPool.find((artwork) => artwork.id === trimmedId);
      if (inQueue) return inQueue;

      return catalog.getArtworkById(trimmedId);
    },

    isFavorite(artworkId: string): boolean {
      return snapshot.favorites.some((artwork) => artwork.id === artworkId);
    },

    async toggleFavorite(artwork: Artwork): Promise<void> {
      favoritesEditGeneration += 1;
      const exists = snapshot.favorites.some((fav) => fav.id === artwork.id);
      const nextFavorites = exists
        ? snapshot.favorites.filter((fav) => fav.id !== artwork.id)
        : [artwork, ...snapshot.favorites];

      const shouldRevertFromFavorites =
        nextFavorites.length === 0 && snapshot.schedule.collection === 'favorites';

      let nextSchedule = snapshot.schedule;
      let revertScheduleGen = scheduleEditGeneration;
      if (shouldRevertFromFavorites) {
        scheduleEditGeneration += 1;
        revertScheduleGen = scheduleEditGeneration;
        nextSchedule = { ...snapshot.schedule, collection: 'masterpieces' };
        commit({ favorites: nextFavorites, schedule: nextSchedule });
      } else {
        commit({ favorites: nextFavorites });
      }

      await enqueueFavoritesWrite(() => persistence.saveFavorites(nextFavorites));

      if (shouldRevertFromFavorites) {
        await enqueueScheduleWrite(async () => {
          if (scheduleEditGeneration !== revertScheduleGen) return;
          await persistence.saveScheduleConfig(nextSchedule);

          let activePool = snapshot.dailyPool;
          if (poolCollection !== 'masterpieces') {
            const refreshed = await catalog
              .fetchArtworks({
                collection: 'masterpieces',
                preferPortrait: nextSchedule.preferPortrait,
                page: 1,
              })
              .catch(() => initialHighlights);

            if (scheduleEditGeneration !== revertScheduleGen) return;
            if (refreshed.length > 0) {
              activePool = refreshed;
              poolCollection = 'masterpieces';
              commit({ dailyPool: refreshed });
            }
          }

          await syncQueue({
            schedule: nextSchedule,
            dailyPool: activePool,
            favorites: snapshot.favorites,
          });
          const nextStatus = await wallpaper.scheduleDailyRotation(nextSchedule);
          if (scheduleEditGeneration === revertScheduleGen) {
            commit({ scheduleStatus: nextStatus });
          }
        });
      } else if (snapshot.schedule.collection === 'favorites') {
        await syncQueue();
      }
    },

    async setTodayArtwork(artwork: Artwork): Promise<void> {
      todayEditGeneration += 1;
      commit({ todayArtwork: artwork });
      await persistence.saveTodayArtwork(artwork, now());
    },

    async shuffleTodayArtwork(): Promise<void> {
      const myTodayGen = ++todayEditGeneration;
      commit({ refreshingDaily: true });
      try {
        const sourcePool = resolveRotationQueue();
        let candidates = sourcePool.filter(
          (artwork) => artwork.id !== snapshot.todayArtwork.id
        );

        if (candidates.length === 0) {
          const nextPage = (poolIndex % 4) + 2;
          const collectionToFetch = resolveCatalogCollection(
            snapshot.schedule.collection
          );
          const more = await catalog
            .fetchArtworks({
              collection: collectionToFetch,
              page: nextPage,
              preferPortrait: snapshot.schedule.preferPortrait,
            })
            .catch(() => initialHighlights);

          if (todayEditGeneration !== myTodayGen) return;

          if (more.length > 0) {
            poolCollection = collectionToFetch;
            commit({ dailyPool: more });
            candidates = more.filter(
              (artwork) => artwork.id !== snapshot.todayArtwork.id
            );
          }
        }

        if (candidates.length > 0 && todayEditGeneration === myTodayGen) {
          poolIndex = (poolIndex + 1) % candidates.length;
          const chosen = candidates[poolIndex];
          commit({ todayArtwork: chosen });
          await persistence.saveTodayArtwork(chosen, now());
        }
      } finally {
        commit({ refreshingDaily: false });
      }
    },

    async applyWallpaper(
      artwork: Artwork,
      overrides?: ApplyWallpaperOverrides
    ): Promise<WallpaperActionFeedback> {
      commit({ applying: true });
      try {
        const target = overrides?.target ?? snapshot.schedule.target;
        const framing = overrides?.framing ?? snapshot.schedule.framing;
        const showCaption = overrides?.showCaption ?? snapshot.schedule.showCaption;

        const feedback = await wallpaper.applyArtworkWallpaper({
          artwork,
          target,
          framing,
          showCaption,
        });

        await recordHistoryEntry({
          artwork,
          appliedAt: feedback.result?.appliedAt ?? now().toISOString(),
          target,
          framing,
          source: 'manual',
        });

        const nextStatus = await wallpaper.getRotationStatus(snapshot.schedule);
        commit({ scheduleStatus: nextStatus });
        return feedback;
      } finally {
        commit({ applying: false });
      }
    },

    async updateSchedule(patch: Partial<DailyScheduleConfig>): Promise<void> {
      const myScheduleGen = ++scheduleEditGeneration;
      const prevSchedule = snapshot.schedule;
      const nextConfig: DailyScheduleConfig = { ...prevSchedule, ...patch };
      commit({ schedule: nextConfig });

      const poolCriteriaChanged =
        (patch.collection !== undefined &&
          patch.collection !== prevSchedule.collection) ||
        (patch.preferPortrait !== undefined &&
          patch.preferPortrait !== prevSchedule.preferPortrait);

      await enqueueScheduleWrite(async () => {
        if (scheduleEditGeneration !== myScheduleGen) return;
        await persistence.saveScheduleConfig(nextConfig);

        let activePool = snapshot.dailyPool;
        if (poolCriteriaChanged && nextConfig.collection !== 'favorites') {
          const refreshed = await catalog
            .fetchArtworks({
              collection: nextConfig.collection,
              preferPortrait: nextConfig.preferPortrait,
              page: 1,
            })
            .catch(() => snapshot.dailyPool);

          if (scheduleEditGeneration !== myScheduleGen) return;
          if (refreshed.length > 0) {
            activePool = refreshed;
            poolCollection = nextConfig.collection;
            commit({ dailyPool: refreshed });
          }
        }

        if (scheduleEditGeneration !== myScheduleGen) return;
        await syncQueue({
          schedule: nextConfig,
          dailyPool: activePool,
          favorites: snapshot.favorites,
        });
        const nextStatus = await wallpaper.scheduleDailyRotation(nextConfig);
        if (scheduleEditGeneration === myScheduleGen) {
          commit({ scheduleStatus: nextStatus });
        }
      });
    },

    async runDailyRotationNow(): Promise<WallpaperActionFeedback> {
      commit({ applying: true });
      try {
        if (nativeSupported) {
          await syncQueue();
          const nativeRes = await wallpaper.runDailyRotationNow();
          if (nativeRes?.success) {
            const matched =
              snapshot.dailyPool.find((artwork) => artwork.id === nativeRes.artworkId) ??
              snapshot.favorites.find((artwork) => artwork.id === nativeRes.artworkId) ??
              initialHighlights.find((artwork) => artwork.id === nativeRes.artworkId) ??
              snapshot.todayArtwork;

            await commitDailyRotation(matched, nativeRes.appliedAt);
            const nextStatus = await wallpaper.getRotationStatus(snapshot.schedule);
            commit({ scheduleStatus: nextStatus });
            return {
              ok: true,
              simulated: false,
              title: 'Daily Rotation Complete',
              message: `Applied "${nativeRes.title}" by ${nativeRes.artist}.`,
            };
          }
        }

        const sourcePool = resolveRotationQueue();
        const recentIds = new Set(snapshot.history.map((record) => record.artwork.id));
        const nextArtwork =
          sourcePool.find(
            (artwork) =>
              artwork.id !== snapshot.todayArtwork.id && !recentIds.has(artwork.id)
          ) ??
          sourcePool.find((artwork) => artwork.id !== snapshot.todayArtwork.id) ??
          snapshot.todayArtwork;

        await commitDailyRotation(nextArtwork, now().toISOString());

        return {
          ok: true,
          simulated: true,
          title: 'Simulated Daily Rotation',
          message: `Rotated Today's Masterpiece to "${nextArtwork.title}". Build the Android APK to apply wallpapers natively in the background.`,
        };
      } finally {
        commit({ applying: false });
      }
    },
  };
}
