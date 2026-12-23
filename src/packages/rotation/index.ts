import { fetchArtworks, getCuratedHighlights } from '../catalog';
import {
  applyArtworkWallpaper,
  getRotationStatus,
  isNativeWallpaperSupported,
  runDailyRotationNow,
  scheduleDailyRotation,
  syncRotationQueue,
} from '../wallpaper';
import { createRotationEngine, type RotationEngine } from './engine';
import { asyncStorageAdapter } from './lib/asyncStorageAdapter';

export {
  createRotationEngine,
  type ApplyWallpaperOverrides,
  type KeyValueStore,
  type RotationCatalogPort,
  type RotationEngine,
  type RotationEngineDeps,
  type RotationSnapshot,
  type RotationWallpaperPort,
} from './engine';
export {
  computeNextRunDate,
  DEFAULT_SCHEDULE_CONFIG,
  describeSchedule,
  formatCountdown,
  formatTime12Hour,
  pickDailyArtwork,
  type AppliedWallpaperRecord,
  type DailyScheduleConfig,
  type FramingMode,
  type ScheduleStatus,
  type WallpaperTarget,
} from './schedule';

export function createAppRotationEngine(): RotationEngine {
  return createRotationEngine({
    catalog: {
      fetchArtworks,
      getCuratedHighlights,
    },
    kv: asyncStorageAdapter,
    wallpaper: {
      isNativeWallpaperSupported,
      applyArtworkWallpaper,
      syncRotationQueue,
      scheduleDailyRotation,
      getRotationStatus,
      runDailyRotationNow,
    },
  });
}
