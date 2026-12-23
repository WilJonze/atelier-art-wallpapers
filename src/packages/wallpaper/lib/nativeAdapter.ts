import {
  applyWallpaperAsync,
  cancelDailyRotationAsync,
  getScheduleStatusAsync,
  isNativeWallpaperSupported,
  runDailyRotationNowAsync,
  scheduleDailyRotationAsync,
  syncArtworkQueueAsync,
} from '../../../../modules/expo-art-wallpaper';
import type { NativeWallpaperPort } from '../controller';

export const nativeWallpaperAdapter: NativeWallpaperPort = {
  isNativeWallpaperSupported,
  applyWallpaperAsync,
  syncArtworkQueueAsync,
  scheduleDailyRotationAsync,
  cancelDailyRotationAsync,
  getScheduleStatusAsync,
  runDailyRotationNowAsync,
};
