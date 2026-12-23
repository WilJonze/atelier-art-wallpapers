import type { Artwork, FetchArtworksParams } from '../../catalog';
import type {
  ApplyArtworkParams,
  RunDailyRotationResult,
  WallpaperActionFeedback,
} from '../../wallpaper/controller';
import {
  createPersistence,
  MAX_HISTORY_ENTRIES,
  type KeyValueStore,
} from './persistence';
import { pickDailyArtwork } from './picker';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type AppliedWallpaperRecord,
  type DailyScheduleConfig,
  type FramingMode,
  type ScheduleStatus,
  type WallpaperTarget,
} from './types';

export interface RotationCatalogPort {
  fetchArtworks(params: FetchArtworksParams): Promise<Artwork[]>;
  getCuratedHighlights(): Artwork[];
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

export interface ApplyWallpaperOverrides {
  target?: WallpaperTarget;
  framing?: FramingMode;
  showCaption?: boolean;
}

export interface RotationEngine {
  getSnapshot(): RotationSnapshot;
  subscribe(listener: () => void): () => void;
  bootstrap(): Promise<void>;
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

export function createRotationEngine(deps: RotationEngineDeps): RotationEngine {
  const { catalog, kv, wallpaper } = deps;
  const now = deps.now ?? (() => new Date());
  const persistence = createPersistence(kv);
  const initialHighlights = catalog.getCuratedHighlights();
  const nativeSupported = wallpaper.isNativeWallpaperSupported();

  const listeners = new Set<() => void>();
  let todayEditGeneration = 0;
  let scheduleEditGeneration = 0;
  let poolIndex = 0;
  let favoritesWriteChain: Promise<void> = Promise.resolve();
  let historyWriteChain: Promise<void> = Promise.resolve();

  let snapshot: RotationSnapshot = {
    ready: false,
    nativeSupported,
    todayArtwork: initialHighlights[0],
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

  function resolveRotationQueue(
    cfg: DailyScheduleConfig,
    pool: Artwork[],
    favs: Artwork[]
  ): Artwork[] {
    return cfg.collection === 'favorites' && favs.length > 0 ? favs : pool;
  }

  async function syncQueue(
    cfg: DailyScheduleConfig,
    pool: Artwork[],
    favs: Artwork[]
  ): Promise<void> {
    const queue = resolveRotationQueue(cfg, pool, favs);
    await wallpaper.syncRotationQueue(queue).catch(() => false);
  }

  async function recordHistoryEntry(
    artwork: Artwork,
    target: DailyScheduleConfig['target'],
    framing: DailyScheduleConfig['framing'],
    source: 'manual' | 'daily_auto',
    appliedAt: string
  ): Promise<void> {
    const entry: AppliedWallpaperRecord = {
      artwork,
      appliedAt,
      target,
      framing,
      source,
    };
    const nextHistory = [
      entry,
      ...snapshot.history.filter((r) => r.artwork.id !== artwork.id),
    ].slice(0, MAX_HISTORY_ENTRIES);
    commit({ history: nextHistory });
    const persistWork = historyWriteChain.then(() =>
      persistence.saveHistory(nextHistory)
    );
    historyWriteChain = persistWork.catch(() => {});
    await persistWork;
  }

  async function tryReconcileNativeRun(
    status: ScheduleStatus,
    candidatePools: Artwork[][],
    startTodayGen: number
  ): Promise<boolean> {
    if (!status.lastArtworkId || !status.lastRunAt) return false;
    const latest = snapshot.history[0];
    if (
      latest &&
      latest.artwork.id === status.lastArtworkId &&
      latest.appliedAt >= status.lastRunAt
    ) {
      return false;
    }

    const matched = candidatePools
      .flat()
      .find((item) => item.id === status.lastArtworkId);
    if (!matched) return false;

    await recordHistoryEntry(
      matched,
      snapshot.schedule.target,
      snapshot.schedule.framing,
      'daily_auto',
      status.lastRunAt
    );

    if (todayEditGeneration === startTodayGen) {
      commit({ todayArtwork: matched });
      await persistence.saveTodayArtwork(matched, now());
    }
    return true;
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

    async bootstrap(): Promise<void> {
      const startTodayGen = todayEditGeneration;
      const startScheduleGen = scheduleEditGeneration;
      const currentDate = now();

      const [storedFavs, storedHistory, storedSchedule, storedToday] =
        await Promise.all([
          persistence.loadFavorites(),
          persistence.loadHistory(),
          persistence.loadScheduleConfig(),
          persistence.loadTodayArtwork(currentDate),
        ]);

      const activeSchedule =
        scheduleEditGeneration === startScheduleGen
          ? storedSchedule
          : snapshot.schedule;

      const recentIds = storedHistory.map((h) => h.artwork.id);
      const initialPick =
        todayEditGeneration === startTodayGen
          ? (storedToday ??
            pickDailyArtwork(initialHighlights, recentIds, currentDate) ??
            initialHighlights[0])
          : snapshot.todayArtwork;

      commit({
        favorites: storedFavs,
        history: storedHistory,
        schedule: activeSchedule,
        todayArtwork: initialPick,
      });

      const status = await wallpaper.getRotationStatus(activeSchedule);
      commit({ scheduleStatus: status, ready: true });

      const reconciledEarly = await tryReconcileNativeRun(
        status,
        [storedFavs, initialHighlights],
        startTodayGen
      );

      let hydratedPool = initialHighlights;
      try {
        const collectionToFetch =
          activeSchedule.collection === 'favorites'
            ? 'masterpieces'
            : activeSchedule.collection;
        const fresh = await catalog.fetchArtworks({
          collection: collectionToFetch,
          preferPortrait: activeSchedule.preferPortrait,
          page: 1,
        });

        if (fresh.length > 0) {
          hydratedPool = fresh;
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

      await syncQueue(snapshot.schedule, hydratedPool, snapshot.favorites);

      if (nativeSupported && snapshot.schedule.enabled) {
        const updatedStatus = await wallpaper
          .scheduleDailyRotation(snapshot.schedule)
          .catch(() => status);
        commit({ scheduleStatus: updatedStatus });
      }
    },

    isFavorite(artworkId: string): boolean {
      return snapshot.favorites.some((item) => item.id === artworkId);
    },

    async toggleFavorite(artwork: Artwork): Promise<void> {
      const exists = snapshot.favorites.some((item) => item.id === artwork.id);
      const nextFavorites = exists
        ? snapshot.favorites.filter((item) => item.id !== artwork.id)
        : [artwork, ...snapshot.favorites];

      const shouldRevertFromFavorites =
        nextFavorites.length === 0 && snapshot.schedule.collection === 'favorites';

      let nextSchedule = snapshot.schedule;
      if (shouldRevertFromFavorites) {
        scheduleEditGeneration += 1;
        nextSchedule = { ...snapshot.schedule, collection: 'masterpieces' };
        commit({ favorites: nextFavorites, schedule: nextSchedule });
      } else {
        commit({ favorites: nextFavorites });
      }

      const persistWork = favoritesWriteChain.then(async () => {
        await persistence.saveFavorites(nextFavorites);
        if (shouldRevertFromFavorites) {
          await persistence.saveScheduleConfig(nextSchedule);
          await syncQueue(nextSchedule, snapshot.dailyPool, nextFavorites);
          const nextStatus = await wallpaper.scheduleDailyRotation(nextSchedule);
          commit({ scheduleStatus: nextStatus });
        } else if (snapshot.schedule.collection === 'favorites') {
          await syncQueue(snapshot.schedule, snapshot.dailyPool, nextFavorites);
        }
      });

      favoritesWriteChain = persistWork.catch(() => {});
      await persistWork;
    },

    async setTodayArtwork(artwork: Artwork): Promise<void> {
      todayEditGeneration += 1;
      commit({ todayArtwork: artwork });
      await persistence.saveTodayArtwork(artwork, now());
    },

    async shuffleTodayArtwork(): Promise<void> {
      todayEditGeneration += 1;
      commit({ refreshingDaily: true });
      try {
        const sourcePool = resolveRotationQueue(
          snapshot.schedule,
          snapshot.dailyPool,
          snapshot.favorites
        );

        let candidates = sourcePool.filter(
          (item) => item.id !== snapshot.todayArtwork.id
        );

        if (candidates.length === 0) {
          const nextPage = (poolIndex % 4) + 2;
          const collectionToFetch =
            snapshot.schedule.collection === 'favorites'
              ? 'masterpieces'
              : snapshot.schedule.collection;
          const more = await catalog
            .fetchArtworks({
              collection: collectionToFetch,
              page: nextPage,
              preferPortrait: snapshot.schedule.preferPortrait,
            })
            .catch(() => initialHighlights);

          if (more.length > 0) {
            commit({ dailyPool: more });
            candidates = more.filter((item) => item.id !== snapshot.todayArtwork.id);
          }
        }

        if (candidates.length > 0) {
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

        await recordHistoryEntry(
          artwork,
          target,
          framing,
          'manual',
          feedback.result?.appliedAt ?? now().toISOString()
        );

        const nextStatus = await wallpaper.getRotationStatus(snapshot.schedule);
        commit({ scheduleStatus: nextStatus });
        return feedback;
      } finally {
        commit({ applying: false });
      }
    },

    async updateSchedule(patch: Partial<DailyScheduleConfig>): Promise<void> {
      scheduleEditGeneration += 1;
      const prevSchedule = snapshot.schedule;
      const nextConfig: DailyScheduleConfig = { ...prevSchedule, ...patch };
      commit({ schedule: nextConfig });
      await persistence.saveScheduleConfig(nextConfig);

      let activePool = snapshot.dailyPool;
      const poolCriteriaChanged =
        (patch.collection !== undefined && patch.collection !== prevSchedule.collection) ||
        (patch.preferPortrait !== undefined &&
          patch.preferPortrait !== prevSchedule.preferPortrait);

      if (poolCriteriaChanged && nextConfig.collection !== 'favorites') {
        const refreshed = await catalog
          .fetchArtworks({
            collection: nextConfig.collection,
            preferPortrait: nextConfig.preferPortrait,
            page: 1,
          })
          .catch(() => snapshot.dailyPool);

        if (refreshed.length > 0) {
          activePool = refreshed;
          commit({ dailyPool: refreshed });
        }
      }

      await syncQueue(nextConfig, activePool, snapshot.favorites);
      const nextStatus = await wallpaper.scheduleDailyRotation(nextConfig);
      commit({ scheduleStatus: nextStatus });
    },

    async runDailyRotationNow(): Promise<WallpaperActionFeedback> {
      commit({ applying: true });
      try {
        if (nativeSupported) {
          await syncQueue(snapshot.schedule, snapshot.dailyPool, snapshot.favorites);
          const nativeRes = await wallpaper.runDailyRotationNow();
          if (nativeRes?.success) {
            const matched =
              snapshot.dailyPool.find((a) => a.id === nativeRes.artworkId) ??
              snapshot.favorites.find((a) => a.id === nativeRes.artworkId) ??
              initialHighlights.find((a) => a.id === nativeRes.artworkId) ??
              snapshot.todayArtwork;

            todayEditGeneration += 1;
            commit({ todayArtwork: matched });
            await persistence.saveTodayArtwork(matched, now());
            await recordHistoryEntry(
              matched,
              snapshot.schedule.target,
              snapshot.schedule.framing,
              'daily_auto',
              nativeRes.appliedAt
            );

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

        const sourcePool = resolveRotationQueue(
          snapshot.schedule,
          snapshot.dailyPool,
          snapshot.favorites
        );
        const recentIds = new Set(snapshot.history.map((h) => h.artwork.id));
        const nextArtwork =
          sourcePool.find(
            (a) => a.id !== snapshot.todayArtwork.id && !recentIds.has(a.id)
          ) ??
          sourcePool.find((a) => a.id !== snapshot.todayArtwork.id) ??
          snapshot.todayArtwork;

        todayEditGeneration += 1;
        commit({ todayArtwork: nextArtwork });
        await persistence.saveTodayArtwork(nextArtwork, now());
        await recordHistoryEntry(
          nextArtwork,
          snapshot.schedule.target,
          snapshot.schedule.framing,
          'daily_auto',
          now().toISOString()
        );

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
