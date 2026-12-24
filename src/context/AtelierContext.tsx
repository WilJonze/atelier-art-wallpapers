import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import {
  createAppRotationEngine,
  type RotationEngine,
  type RotationSnapshot,
} from '../packages/rotation';

type AtelierContextValue = RotationSnapshot &
  Pick<
    RotationEngine,
    | 'findArtworkById'
    | 'isFavorite'
    | 'toggleFavorite'
    | 'shuffleTodayArtwork'
    | 'applyWallpaper'
    | 'updateSchedule'
    | 'runDailyRotationNow'
  > & {
    setTodayArtworkDirectly: RotationEngine['setTodayArtwork'];
  };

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
      findArtworkById: engine.findArtworkById,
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
