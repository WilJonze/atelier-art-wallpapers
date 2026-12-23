import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  fetchArtworks,
  getCuratedHighlights,
  type Artwork,
} from '../packages/catalog';
import {
  DEFAULT_SCHEDULE_CONFIG,
  pickDailyArtwork,
  type AppliedWallpaperRecord,
  type DailyScheduleConfig,
  type FramingMode,
  type ScheduleStatus,
  type WallpaperTarget,
} from '../packages/rotation';
import {
  loadFavorites,
  loadHistory,
  loadScheduleConfig,
  loadTodayArtwork,
  saveFavorites,
  saveHistory,
  saveScheduleConfig,
  saveTodayArtwork,
} from '../packages/storage';
import {
  applyArtworkWallpaper,
  getRotationStatus,
  isNativeWallpaperSupported,
  runDailyRotationNow as runNativeDailyRotationNow,
  scheduleDailyRotation,
  syncRotationQueue,
  type WallpaperActionFeedback,
} from '../packages/wallpaper';

interface AtelierContextValue {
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
  isFavorite: (artworkId: string) => boolean;
  toggleFavorite: (artwork: Artwork) => Promise<void>;
  shuffleTodayArtwork: () => Promise<void>;
  setTodayArtworkDirectly: (artwork: Artwork) => Promise<void>;
  applyWallpaper: (
    artwork: Artwork,
    overrides?: { target?: WallpaperTarget; framing?: FramingMode; showCaption?: boolean }
  ) => Promise<WallpaperActionFeedback>;
  updateSchedule: (patch: Partial<DailyScheduleConfig>) => Promise<void>;
  runDailyRotationNow: () => Promise<WallpaperActionFeedback>;
}

const AtelierContext = createContext<AtelierContextValue | null>(null);

export function AtelierProvider({ children }: { children: React.ReactNode }) {
  const initialCurated = useMemo(() => getCuratedHighlights(), []);
  const nativeSupported = useMemo(() => isNativeWallpaperSupported(), []);

  const [ready, setReady] = useState(false);
  const [dailyPool, setDailyPool] = useState<Artwork[]>(initialCurated);
  const [todayArtwork, setTodayArtwork] = useState<Artwork>(initialCurated[0]);
  const [favorites, setFavorites] = useState<Artwork[]>([]);
  const [history, setHistory] = useState<AppliedWallpaperRecord[]>([]);
  const [schedule, setSchedule] = useState<DailyScheduleConfig>(DEFAULT_SCHEDULE_CONFIG);
  const [scheduleStatus, setScheduleStatus] = useState<ScheduleStatus>({
    enabled: DEFAULT_SCHEDULE_CONFIG.enabled,
    nativeSupported,
    nextRunAt: null,
    lastRunAt: null,
    lastArtworkId: null,
    lastArtworkTitle: null,
    lastError: null,
  });
  const [applying, setApplying] = useState(false);
  const [refreshingDaily, setRefreshingDaily] = useState(false);

  const poolIndexRef = useRef(0);

  // Sync queue to native Android WorkManager whenever pool / favorites / collection changes
  const syncNativeQueue = useCallback(
    async (cfg: DailyScheduleConfig, pool: Artwork[], favs: Artwork[]) => {
      const sourceQueue =
        cfg.collection === 'favorites' && favs.length > 0 ? favs : pool;
      await syncRotationQueue(sourceQueue).catch(() => false);
    },
    []
  );

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      const [storedFavs, storedHistory, storedSchedule, storedToday] =
        await Promise.all([
          loadFavorites(),
          loadHistory(),
          loadScheduleConfig(),
          loadTodayArtwork(),
        ]);

      if (!active) return;

      setFavorites(storedFavs);
      setHistory(storedHistory);
      setSchedule(storedSchedule);

      const recentIds = storedHistory.map((h) => h.artwork.id);
      const initialPick =
        storedToday ??
        pickDailyArtwork(initialCurated, recentIds) ??
        initialCurated[0];
      setTodayArtwork(initialPick);

      const status = await getRotationStatus(storedSchedule);
      if (!active) return;
      setScheduleStatus(status);
      setReady(true);

      // Hydrate live museum pool in background for fresh daily queue
      try {
        const collectionToFetch =
          storedSchedule.collection === 'favorites'
            ? 'masterpieces'
            : storedSchedule.collection;
        const fresh = await fetchArtworks({
          collection: collectionToFetch,
          preferPortrait: storedSchedule.preferPortrait,
          page: 1,
        });
        if (!active) return;
        if (fresh.length > 0) {
          setDailyPool(fresh);
          await syncNativeQueue(storedSchedule, fresh, storedFavs);
          if (!storedToday) {
            const pick = pickDailyArtwork(fresh, recentIds) ?? fresh[0];
            setTodayArtwork(pick);
            await saveTodayArtwork(pick);
          }
        }
      } catch {
        await syncNativeQueue(storedSchedule, initialCurated, storedFavs);
      }

      // Ensure native periodic work matches persisted schedule on startup
      if (nativeSupported && storedSchedule.enabled) {
        const updatedStatus = await scheduleDailyRotation(storedSchedule).catch(
          () => status
        );
        if (active) setScheduleStatus(updatedStatus);
      }
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, [initialCurated, nativeSupported, syncNativeQueue]);

  const isFavorite = useCallback(
    (artworkId: string) => favorites.some((item) => item.id === artworkId),
    [favorites]
  );

  const toggleFavorite = useCallback(
    async (artwork: Artwork) => {
      let next: Artwork[] = [];
      setFavorites((prev) => {
        const exists = prev.some((item) => item.id === artwork.id);
        next = exists
          ? prev.filter((item) => item.id !== artwork.id)
          : [artwork, ...prev];
        return next;
      });
      await saveFavorites(next);
      if (schedule.collection === 'favorites') {
        await syncNativeQueue(schedule, dailyPool, next);
      }
    },
    [dailyPool, schedule, syncNativeQueue]
  );

  const setTodayArtworkDirectly = useCallback(async (artwork: Artwork) => {
    setTodayArtwork(artwork);
    await saveTodayArtwork(artwork);
  }, []);

  const shuffleTodayArtwork = useCallback(async () => {
    setRefreshingDaily(true);
    try {
      const sourcePool =
        schedule.collection === 'favorites' && favorites.length > 0
          ? favorites
          : dailyPool;

      let candidates = sourcePool.filter((item) => item.id !== todayArtwork.id);
      if (candidates.length === 0) {
        const nextPage = ((poolIndexRef.current % 4) + 2);
        const more = await fetchArtworks({
          collection:
            schedule.collection === 'favorites'
              ? 'masterpieces'
              : schedule.collection,
          page: nextPage,
          preferPortrait: schedule.preferPortrait,
        }).catch(() => initialCurated);

        if (more.length > 0) {
          setDailyPool(more);
          candidates = more.filter((item) => item.id !== todayArtwork.id);
        }
      }

      if (candidates.length > 0) {
        poolIndexRef.current = (poolIndexRef.current + 1) % candidates.length;
        const chosen = candidates[poolIndexRef.current];
        setTodayArtwork(chosen);
        await saveTodayArtwork(chosen);
      }
    } finally {
      setRefreshingDaily(false);
    }
  }, [dailyPool, favorites, initialCurated, schedule, todayArtwork.id]);

  const recordAppliedHistory = useCallback(
    async (
      artwork: Artwork,
      target: WallpaperTarget,
      framing: FramingMode,
      source: 'manual' | 'daily_auto',
      appliedAt: string
    ) => {
      const entry: AppliedWallpaperRecord = {
        artwork,
        appliedAt,
        target,
        framing,
        source,
      };
      let nextHistory: AppliedWallpaperRecord[] = [];
      setHistory((prev) => {
        nextHistory = [entry, ...prev.filter((r) => r.artwork.id !== artwork.id)].slice(
          0,
          60
        );
        return nextHistory;
      });
      await saveHistory(nextHistory);
    },
    []
  );

  const applyWallpaper = useCallback(
    async (
      artwork: Artwork,
      overrides?: {
        target?: WallpaperTarget;
        framing?: FramingMode;
        showCaption?: boolean;
      }
    ): Promise<WallpaperActionFeedback> => {
      setApplying(true);
      try {
        const target = overrides?.target ?? schedule.target;
        const framing = overrides?.framing ?? schedule.framing;
        const showCaption = overrides?.showCaption ?? schedule.showCaption;

        const feedback = await applyArtworkWallpaper({
          artwork,
          target,
          framing,
          showCaption,
        });

        await recordAppliedHistory(
          artwork,
          target,
          framing,
          'manual',
          feedback.result?.appliedAt ?? new Date().toISOString()
        );

        const nextStatus = await getRotationStatus(schedule);
        setScheduleStatus(nextStatus);
        return feedback;
      } finally {
        setApplying(false);
      }
    },
    [recordAppliedHistory, schedule]
  );

  const updateSchedule = useCallback(
    async (patch: Partial<DailyScheduleConfig>) => {
      const nextConfig: DailyScheduleConfig = { ...schedule, ...patch };
      setSchedule(nextConfig);
      await saveScheduleConfig(nextConfig);

      // If collection or portrait preference changed, refresh the daily queue
      let activePool = dailyPool;
      if (
        (patch.collection && patch.collection !== schedule.collection) ||
        (patch.preferPortrait !== undefined &&
          patch.preferPortrait !== schedule.preferPortrait)
      ) {
        if (nextConfig.collection !== 'favorites') {
          const refreshed = await fetchArtworks({
            collection: nextConfig.collection,
            preferPortrait: nextConfig.preferPortrait,
            page: 1,
          }).catch(() => dailyPool);
          if (refreshed.length > 0) {
            activePool = refreshed;
            setDailyPool(refreshed);
          }
        }
      }

      await syncNativeQueue(nextConfig, activePool, favorites);
      const nextStatus = await scheduleDailyRotation(nextConfig);
      setScheduleStatus(nextStatus);
    },
    [dailyPool, favorites, schedule, syncNativeQueue]
  );

  const runDailyRotationNow = useCallback(async (): Promise<WallpaperActionFeedback> => {
    setApplying(true);
    try {
      if (nativeSupported) {
        await syncNativeQueue(schedule, dailyPool, favorites);
        const nativeRes = await runNativeDailyRotationNow();
        if (nativeRes?.success) {
          const matched =
            dailyPool.find((a) => a.id === nativeRes.artworkId) ??
            favorites.find((a) => a.id === nativeRes.artworkId) ??
            todayArtwork;
          setTodayArtwork(matched);
          await saveTodayArtwork(matched);
          await recordAppliedHistory(
            matched,
            schedule.target,
            schedule.framing,
            'daily_auto',
            nativeRes.appliedAt
          );
          const nextStatus = await getRotationStatus(schedule);
          setScheduleStatus(nextStatus);
          return {
            ok: true,
            simulated: false,
            title: 'Daily Rotation Complete',
            message: `Applied "${nativeRes.title}" by ${nativeRes.artist}.`,
          };
        }
      }

      // Preview fallback: advance today's artwork and record simulated rotation
      const sourcePool =
        schedule.collection === 'favorites' && favorites.length > 0
          ? favorites
          : dailyPool;
      const recentIds = history.map((h) => h.artwork.id);
      const nextArtwork =
        sourcePool.find((a) => a.id !== todayArtwork.id && !recentIds.includes(a.id)) ??
        sourcePool.find((a) => a.id !== todayArtwork.id) ??
        todayArtwork;

      setTodayArtwork(nextArtwork);
      await saveTodayArtwork(nextArtwork);
      await recordAppliedHistory(
        nextArtwork,
        schedule.target,
        schedule.framing,
        'daily_auto',
        new Date().toISOString()
      );
      return {
        ok: true,
        simulated: true,
        title: 'Simulated Daily Rotation',
        message: `Rotated Today's Masterpiece to "${nextArtwork.title}". Build the Android APK to apply wallpapers natively in the background.`,
      };
    } finally {
      setApplying(false);
    }
  }, [
    dailyPool,
    favorites,
    history,
    nativeSupported,
    recordAppliedHistory,
    schedule,
    syncNativeQueue,
    todayArtwork,
  ]);

  const value = useMemo<AtelierContextValue>(
    () => ({
      ready,
      nativeSupported,
      todayArtwork,
      dailyPool,
      favorites,
      history,
      schedule,
      scheduleStatus,
      applying,
      refreshingDaily,
      isFavorite,
      toggleFavorite,
      shuffleTodayArtwork,
      setTodayArtworkDirectly,
      applyWallpaper,
      updateSchedule,
      runDailyRotationNow,
    }),
    [
      applying,
      applyWallpaper,
      dailyPool,
      favorites,
      history,
      isFavorite,
      nativeSupported,
      ready,
      refreshingDaily,
      runDailyRotationNow,
      schedule,
      scheduleStatus,
      setTodayArtworkDirectly,
      shuffleTodayArtwork,
      todayArtwork,
      toggleFavorite,
      updateSchedule,
    ]
  );

  return <AtelierContext.Provider value={value}>{children}</AtelierContext.Provider>;
}

export function useAtelier(): AtelierContextValue {
  const ctx = useContext(AtelierContext);
  if (!ctx) {
    throw new Error('useAtelier must be used inside AtelierProvider');
  }
  return ctx;
}
