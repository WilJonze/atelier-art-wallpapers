import { fetchArtworks, getArtworkById, getCuratedHighlights } from '../catalog';
import {
  applyArtworkWallpaper,
  getRotationStatus,
  isNativeWallpaperSupported,
  runDailyRotationNow,
  scheduleDailyRotation,
  syncRotationQueue,
} from '../wallpaper';
import {
  createRotationEngine,
  type ApplyWallpaperOverrides,
  type RotationEngine,
  type RotationSnapshot,
} from './engine';
import { asyncStorageAdapter } from './lib/asyncStorageAdapter';

export type { ApplyWallpaperOverrides, RotationEngine, RotationSnapshot };

export function createAppRotationEngine(): RotationEngine {
  return createRotationEngine({
    catalog: {
      fetchArtworks,
      getCuratedHighlights,
      getArtworkById,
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
