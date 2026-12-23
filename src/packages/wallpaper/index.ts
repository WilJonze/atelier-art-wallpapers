import { createWallpaperController } from './controller';
import { deviceMediaAdapter } from './lib/mediaAdapter';
import { nativeWallpaperAdapter } from './lib/nativeAdapter';

export {
  createWallpaperController,
  type ApplyArtworkParams,
  type ApplyWallpaperPayload,
  type ApplyWallpaperResult,
  type MediaSavePort,
  type NativeWallpaperPort,
  type RunDailyRotationResult,
  type WallpaperActionFeedback,
  type WallpaperController,
} from './controller';

const defaultController = createWallpaperController(
  nativeWallpaperAdapter,
  deviceMediaAdapter
);

export const isNativeWallpaperSupported = defaultController.isNativeWallpaperSupported;
export const applyArtworkWallpaper = defaultController.applyArtworkWallpaper;
export const saveArtworkToDevice = defaultController.saveArtworkToDevice;
export const syncRotationQueue = defaultController.syncRotationQueue;
export const scheduleDailyRotation = defaultController.scheduleDailyRotation;
export const cancelDailyRotation = defaultController.cancelDailyRotation;
export const getRotationStatus = defaultController.getRotationStatus;
export const runDailyRotationNow = defaultController.runDailyRotationNow;
