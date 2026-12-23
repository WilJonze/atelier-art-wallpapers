import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import type { Artwork } from '../packages/catalog';
import {
  createAppRotationEngine,
  type ApplyWallpaperOverrides,
  type AppliedWallpaperRecord,
  type DailyScheduleConfig,
  type RotationEngine,
  type ScheduleStatus,
} from '../packages/rotation';
import type { WallpaperActionFeedback } from '../packages/wallpaper';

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
    overrides?: ApplyWallpaperOverrides
  ) => Promise<WallpaperActionFeedback>;
  updateSchedule: (patch: Partial<DailyScheduleConfig>) => Promise<void>;
  runDailyRotationNow: () => Promise<WallpaperActionFeedback>;
}

const AtelierContext = createContext<AtelierContextValue | null>(null);

export function AtelierProvider({ children }: { children: React.ReactNode }) {
  const engineRef = useRef<RotationEngine | null>(null);
  if (engineRef.current === null) {
    engineRef.current = createAppRotationEngine();
  }
  const engine = engineRef.current;

  const snapshot = useSyncExternalStore(
    engine.subscribe,
    engine.getSnapshot,
    engine.getSnapshot
  );

  useEffect(() => {
    void engine.bootstrap();
  }, [engine]);

  const value = useMemo<AtelierContextValue>(
    () => ({
      ...snapshot,
      isFavorite: engine.isFavorite,
      toggleFavorite: engine.toggleFavorite,
      shuffleTodayArtwork: engine.shuffleTodayArtwork,
      setTodayArtworkDirectly: engine.setTodayArtwork,
      applyWallpaper: engine.applyWallpaper,
      updateSchedule: engine.updateSchedule,
      runDailyRotationNow: engine.runDailyRotationNow,
    }),
    [engine, snapshot]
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
