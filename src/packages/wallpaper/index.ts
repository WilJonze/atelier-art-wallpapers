import { getNativeWallpaperModule } from '../../../modules/expo-art-wallpaper';
import { createWallpaperController } from './controller';
import { deviceMediaAdapter } from './lib/mediaAdapter';

const defaultController = createWallpaperController({
  nativeBridge: getNativeWallpaperModule(),
  mediaBridge: deviceMediaAdapter,
});

export const isNativeWallpaperSupported = defaultController.isNativeWallpaperSupported;
export const applyArtworkWallpaper = defaultController.applyArtworkWallpaper;
export const saveArtworkToDevice = defaultController.saveArtworkToDevice;
export const syncRotationQueue = defaultController.syncRotationQueue;
export const scheduleDailyRotation = defaultController.scheduleDailyRotation;
export const getRotationStatus = defaultController.getRotationStatus;
export const runDailyRotationNow = defaultController.runDailyRotationNow;
