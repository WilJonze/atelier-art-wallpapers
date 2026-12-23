import { requireOptionalNativeModule } from 'expo-modules-core';
import type { Artwork } from '../../src/packages/catalog';
import {
  computeNextRunDate,
  type DailyScheduleConfig,
  type FramingMode,
  type ScheduleStatus,
  type WallpaperTarget,
} from '../../src/packages/rotation/schedule';

export interface ApplyWallpaperOptions {
  artworkId: string;
  imageUrl: string;
  target: WallpaperTarget;
  framing: FramingMode;
  showCaption: boolean;
  title: string;
  artist: string;
  date: string;
  matteColor: string;
}

export interface ApplyWallpaperResult {
  success: boolean;
  simulated?: boolean;
  width?: number;
  height?: number;
  appliedAt: string;
}

export interface RunDailyRotationResult {
  success: boolean;
  simulated?: boolean;
  artworkId: string;
  title: string;
  artist: string;
  appliedAt: string;
}

interface NativeExpoArtWallpaperModule {
  isNativeWallpaperSupported(): boolean;
  applyWallpaperAsync(options: ApplyWallpaperOptions): Promise<ApplyWallpaperResult>;
  syncArtworkQueueAsync(artworksJson: string): Promise<boolean>;
  scheduleDailyRotationAsync(config: DailyScheduleConfig): Promise<ScheduleStatus>;
  cancelDailyRotationAsync(): Promise<ScheduleStatus>;
  getScheduleStatusAsync(): Promise<ScheduleStatus>;
  runDailyRotationNowAsync(): Promise<RunDailyRotationResult>;
}

const NativeModule =
  requireOptionalNativeModule<NativeExpoArtWallpaperModule>('ExpoArtWallpaper');

export function isNativeWallpaperSupported(): boolean {
  try {
    return Boolean(NativeModule?.isNativeWallpaperSupported?.());
  } catch {
    return false;
  }
}

export async function applyWallpaperAsync(
  options: ApplyWallpaperOptions
): Promise<ApplyWallpaperResult> {
  if (NativeModule) {
    return NativeModule.applyWallpaperAsync(options);
  }
  return {
    success: true,
    simulated: true,
    appliedAt: new Date().toISOString(),
  };
}

export async function syncArtworkQueueAsync(artworks: Artwork[]): Promise<boolean> {
  if (!NativeModule) return false;
  const compact = artworks.slice(0, 45).map((item) => ({
    id: item.id,
    title: item.title,
    artist: item.artist,
    date: item.date,
    imageUrl: item.imageUrl,
    dominantColor: item.dominantColor,
  }));
  return NativeModule.syncArtworkQueueAsync(JSON.stringify(compact));
}

export async function scheduleDailyRotationAsync(
  config: DailyScheduleConfig
): Promise<ScheduleStatus> {
  if (NativeModule) {
    return NativeModule.scheduleDailyRotationAsync(config);
  }
  const nextRunAt = config.enabled
    ? computeNextRunDate(config.hour, config.minute).toISOString()
    : null;
  return {
    enabled: config.enabled,
    nativeSupported: false,
    nextRunAt,
    lastRunAt: null,
    lastArtworkId: null,
    lastArtworkTitle: null,
    lastError: null,
  };
}

export async function cancelDailyRotationAsync(): Promise<ScheduleStatus> {
  if (NativeModule) {
    return NativeModule.cancelDailyRotationAsync();
  }
  return {
    enabled: false,
    nativeSupported: false,
    nextRunAt: null,
    lastRunAt: null,
    lastArtworkId: null,
    lastArtworkTitle: null,
    lastError: null,
  };
}

export async function getScheduleStatusAsync(
  fallbackConfig?: DailyScheduleConfig
): Promise<ScheduleStatus> {
  if (NativeModule) {
    return NativeModule.getScheduleStatusAsync();
  }
  const nextRunAt = fallbackConfig?.enabled
    ? computeNextRunDate(fallbackConfig.hour, fallbackConfig.minute).toISOString()
    : null;
  return {
    enabled: Boolean(fallbackConfig?.enabled),
    nativeSupported: false,
    nextRunAt,
    lastRunAt: null,
    lastArtworkId: null,
    lastArtworkTitle: null,
    lastError: null,
  };
}

export async function runDailyRotationNowAsync(): Promise<RunDailyRotationResult | null> {
  if (NativeModule) {
    return NativeModule.runDailyRotationNowAsync();
  }
  return null;
}
