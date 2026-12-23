import type { Artwork } from '../catalog';
import {
  computeNextRunDate,
  type DailyScheduleConfig,
  type FramingMode,
  type ScheduleStatus,
  type WallpaperTarget,
} from '../rotation/schedule';

export interface ApplyWallpaperPayload {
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

export interface NativeWallpaperPort {
  isNativeWallpaperSupported(): boolean;
  applyWallpaperAsync(options: ApplyWallpaperPayload): Promise<ApplyWallpaperResult>;
  syncArtworkQueueAsync(artworks: Artwork[]): Promise<boolean>;
  scheduleDailyRotationAsync(config: DailyScheduleConfig): Promise<ScheduleStatus>;
  cancelDailyRotationAsync(): Promise<ScheduleStatus>;
  getScheduleStatusAsync(fallbackConfig?: DailyScheduleConfig): Promise<ScheduleStatus>;
  runDailyRotationNowAsync(): Promise<RunDailyRotationResult | null>;
}

export interface MediaSavePort {
  saveArtwork(artwork: Artwork): Promise<{ ok: boolean; message: string }>;
}

export interface ApplyArtworkParams {
  artwork: Artwork;
  target: WallpaperTarget;
  framing: FramingMode;
  showCaption: boolean;
}

export interface WallpaperActionFeedback {
  ok: boolean;
  simulated: boolean;
  title: string;
  message: string;
  result?: ApplyWallpaperResult;
}

export interface WallpaperController {
  isNativeWallpaperSupported(): boolean;
  applyArtworkWallpaper(params: ApplyArtworkParams): Promise<WallpaperActionFeedback>;
  saveArtworkToDevice(artwork: Artwork): Promise<{ ok: boolean; message: string }>;
  syncRotationQueue(artworks: Artwork[]): Promise<boolean>;
  scheduleDailyRotation(config: DailyScheduleConfig): Promise<ScheduleStatus>;
  cancelDailyRotation(): Promise<ScheduleStatus>;
  getRotationStatus(fallbackConfig?: DailyScheduleConfig): Promise<ScheduleStatus>;
  runDailyRotationNow(): Promise<RunDailyRotationResult | null>;
}

export function createWallpaperController(
  nativePort: NativeWallpaperPort,
  mediaPort: MediaSavePort
): WallpaperController {
  return {
    isNativeWallpaperSupported(): boolean {
      return nativePort.isNativeWallpaperSupported();
    },

    async applyArtworkWallpaper(
      params: ApplyArtworkParams
    ): Promise<WallpaperActionFeedback> {
      const { artwork, target, framing, showCaption } = params;
      const nativeSupported = nativePort.isNativeWallpaperSupported();

      const result = await nativePort.applyWallpaperAsync({
        artworkId: artwork.id,
        imageUrl: artwork.imageUrl,
        target,
        framing,
        showCaption,
        title: artwork.title,
        artist: artwork.artist,
        date: artwork.date,
        matteColor: artwork.dominantColor,
      });

      if (result.simulated || !nativeSupported) {
        return {
          ok: true,
          simulated: true,
          title: 'Preview Mode',
          message:
            'Saved to wallpaper history! To apply wallpapers directly to your Android home/lock screen and enable background daily rotation, build and install the Android APK (see README).',
          result,
        };
      }

      const targetLabel =
        target === 'both'
          ? 'Home & Lock screen'
          : target === 'lock'
            ? 'Lock screen'
            : 'Home screen';

      return {
        ok: true,
        simulated: false,
        title: 'Wallpaper Applied',
        message: `"${artwork.title}" is now set on your ${targetLabel}.`,
        result,
      };
    },

    saveArtworkToDevice(artwork: Artwork) {
      return mediaPort.saveArtwork(artwork);
    },

    syncRotationQueue(artworks: Artwork[]) {
      return nativePort.syncArtworkQueueAsync(artworks);
    },

    async scheduleDailyRotation(config: DailyScheduleConfig): Promise<ScheduleStatus> {
      if (!nativePort.isNativeWallpaperSupported()) {
        return {
          enabled: config.enabled,
          nativeSupported: false,
          nextRunAt: config.enabled
            ? computeNextRunDate(config.hour, config.minute).toISOString()
            : null,
          lastRunAt: null,
          lastArtworkId: null,
          lastArtworkTitle: null,
          lastError: null,
        };
      }
      return nativePort.scheduleDailyRotationAsync(config);
    },

    cancelDailyRotation() {
      return nativePort.cancelDailyRotationAsync();
    },

    getRotationStatus(fallbackConfig?: DailyScheduleConfig) {
      return nativePort.getScheduleStatusAsync(fallbackConfig);
    },

    runDailyRotationNow() {
      return nativePort.runDailyRotationNowAsync();
    },
  };
}
