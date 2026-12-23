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
  type ScheduleStatus,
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

export interface RotationEngine {
  getSnapshot(): RotationSnapshot;
  subscribe(listener: () => void): () => void;
  bootstrap(): Promise<void>;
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
    await persistence.saveHistory(nextHistory);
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
  };
}
