import type { Artwork } from '../catalog';
import {
  computeNextRunDate,
  type DailyScheduleConfig,
  type FramingMode,
  type ScheduleStatus,
  type WallpaperTarget,
} from '../rotation/schedule';

const MAX_ROTATION_QUEUE_SIZE = 45;

const PREVIEW_MODE_MESSAGE =
  'Saved to wallpaper history! To apply wallpapers directly to your Android home/lock screen and enable background daily rotation, build and install the Android APK (see README).';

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

export interface NativeWallpaperBridge {
  isNativeWallpaperSupported(): boolean;
  applyWallpaperAsync(options: ApplyWallpaperPayload): Promise<ApplyWallpaperResult>;
  syncArtworkQueueAsync(artworksJson: string): Promise<boolean>;
  scheduleDailyRotationAsync(config: DailyScheduleConfig): Promise<ScheduleStatus>;
  getScheduleStatusAsync(): Promise<ScheduleStatus>;
  runDailyRotationNowAsync(): Promise<RunDailyRotationResult>;
}

export interface MediaSavePort {
  saveArtwork(artwork: Artwork): Promise<{ ok: boolean; message: string }>;
}

export interface WallpaperControllerDeps {
  nativeBridge: NativeWallpaperBridge | null;
  mediaPort: MediaSavePort;
  now?: () => Date;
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
  getRotationStatus(fallbackConfig?: DailyScheduleConfig): Promise<ScheduleStatus>;
  runDailyRotationNow(): Promise<RunDailyRotationResult | null>;
}

function formatDisplayTargetLabel(target: WallpaperTarget): string {
  if (target === 'both') return 'Home & Lock screen';
  if (target === 'lock') return 'Lock screen';
  return 'Home screen';
}

function buildPreviewFeedback(result: ApplyWallpaperResult): WallpaperActionFeedback {
  return {
    ok: true,
    simulated: true,
    title: 'Preview Mode',
    message: PREVIEW_MODE_MESSAGE,
    result,
  };
}

function serializeRotationQueue(artworks: Artwork[]): string {
  const compactQueue = artworks.slice(0, MAX_ROTATION_QUEUE_SIZE).map((artwork) => ({
    id: artwork.id,
    title: artwork.title,
    artist: artwork.artist,
    date: artwork.date,
    imageUrl: artwork.imageUrl,
    dominantColor: artwork.dominantColor,
  }));
  return JSON.stringify(compactQueue);
}

export function createWallpaperController(
  deps: WallpaperControllerDeps
): WallpaperController {
  const { nativeBridge, mediaPort } = deps;
  const now = deps.now ?? (() => new Date());

  function hasNativeSupport(): boolean {
    if (!nativeBridge) {
      return false;
    }
    try {
      return Boolean(nativeBridge.isNativeWallpaperSupported());
    } catch {
      return false;
    }
  }

  function buildPreviewScheduleStatus(config?: DailyScheduleConfig): ScheduleStatus {
    const enabled = Boolean(config?.enabled);
    const nextRunAt =
      enabled && config
        ? computeNextRunDate(config.hour, config.minute, now()).toISOString()
        : null;
    return {
      enabled,
      nativeSupported: false,
      nextRunAt,
      lastRunAt: null,
      lastArtworkId: null,
      lastArtworkTitle: null,
      lastError: null,
    };
  }

  return {
    isNativeWallpaperSupported(): boolean {
      return hasNativeSupport();
    },

    async applyArtworkWallpaper(
      params: ApplyArtworkParams
    ): Promise<WallpaperActionFeedback> {
      const { artwork, target, framing, showCaption } = params;

      if (!hasNativeSupport() || !nativeBridge) {
        return buildPreviewFeedback({
          success: true,
          simulated: true,
          appliedAt: now().toISOString(),
        });
      }

      const result = await nativeBridge.applyWallpaperAsync({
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

      if (result.simulated) {
        return buildPreviewFeedback(result);
      }

      return {
        ok: true,
        simulated: false,
        title: 'Wallpaper Applied',
        message: `"${artwork.title}" is now set on your ${formatDisplayTargetLabel(target)}.`,
        result,
      };
    },

    saveArtworkToDevice(artwork: Artwork) {
      return mediaPort.saveArtwork(artwork);
    },

    async syncRotationQueue(artworks: Artwork[]): Promise<boolean> {
      if (!hasNativeSupport() || !nativeBridge) {
        return false;
      }
      return nativeBridge.syncArtworkQueueAsync(serializeRotationQueue(artworks));
    },

    async scheduleDailyRotation(config: DailyScheduleConfig): Promise<ScheduleStatus> {
      if (!hasNativeSupport() || !nativeBridge) {
        return buildPreviewScheduleStatus(config);
      }
      return nativeBridge.scheduleDailyRotationAsync(config);
    },

    async getRotationStatus(
      fallbackConfig?: DailyScheduleConfig
    ): Promise<ScheduleStatus> {
      if (!hasNativeSupport() || !nativeBridge) {
        return buildPreviewScheduleStatus(fallbackConfig);
      }
      return nativeBridge.getScheduleStatusAsync();
    },

    async runDailyRotationNow(): Promise<RunDailyRotationResult | null> {
      if (!hasNativeSupport() || !nativeBridge) {
        return null;
      }
      return nativeBridge.runDailyRotationNowAsync();
    },
  };
}
