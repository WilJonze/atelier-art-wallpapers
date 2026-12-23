import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativeApplyWallpaperOptions {
  artworkId: string;
  imageUrl: string;
  target: string;
  framing: string;
  showCaption: boolean;
  title: string;
  artist: string;
  date: string;
  matteColor: string;
}

export interface NativeApplyWallpaperResult {
  success: boolean;
  simulated?: boolean;
  width?: number;
  height?: number;
  appliedAt: string;
}

export interface NativeScheduleConfig {
  enabled: boolean;
  hour: number;
  minute: number;
  target: string;
  framing: string;
  showCaption: boolean;
  collection: string;
  wifiOnly: boolean;
}

export interface NativeScheduleStatus {
  enabled: boolean;
  nativeSupported: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastArtworkId: string | null;
  lastArtworkTitle: string | null;
  lastError: string | null;
}

export interface NativeRunDailyRotationResult {
  success: boolean;
  simulated?: boolean;
  artworkId: string;
  title: string;
  artist: string;
  appliedAt: string;
}

export interface NativeExpoArtWallpaperModule {
  isNativeWallpaperSupported(): boolean;
  applyWallpaperAsync(
    options: NativeApplyWallpaperOptions
  ): Promise<NativeApplyWallpaperResult>;
  syncArtworkQueueAsync(artworksJson: string): Promise<boolean>;
  scheduleDailyRotationAsync(config: NativeScheduleConfig): Promise<NativeScheduleStatus>;
  getScheduleStatusAsync(): Promise<NativeScheduleStatus>;
  runDailyRotationNowAsync(): Promise<NativeRunDailyRotationResult>;
}

const nativeWallpaperModule =
  requireOptionalNativeModule<NativeExpoArtWallpaperModule>('ExpoArtWallpaper');

export function getNativeWallpaperModule(): NativeExpoArtWallpaperModule | null {
  return nativeWallpaperModule;
}
