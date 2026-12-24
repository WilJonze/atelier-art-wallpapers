import { getCollectionById, type Artwork } from '../catalog';
import {
  computeNextRunDate,
  type DailyScheduleConfig,
  type ScheduleStatus,
} from '../rotation/schedule';
import {
  getDisplayTargetSpec,
  type FramingMode,
  type WallpaperTarget,
} from './specs';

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
  artworkId: string;
  title: string;
  artist: string;
  appliedAt: string;
}

export type NativeSchedulePayload = Omit<DailyScheduleConfig, 'preferPortrait'> & {
  fallbackQuery: string;
};

export interface SaveArtworkResult {
  ok: boolean;
  message: string;
}

export interface NativeWallpaperBridge {
  isNativeWallpaperSupported(): boolean;
  applyWallpaperAsync(options: ApplyWallpaperPayload): Promise<ApplyWallpaperResult>;
  syncArtworkQueueAsync(artworksJson: string): Promise<boolean>;
  scheduleDailyRotationAsync(config: NativeSchedulePayload): Promise<ScheduleStatus>;
  getScheduleStatusAsync(): Promise<ScheduleStatus>;
  runDailyRotationNowAsync(): Promise<RunDailyRotationResult>;
}

export interface DeviceMediaBridge {
  isWeb(): boolean;
  openUrl(url: string): Promise<void>;
  requestGalleryPermission(): Promise<boolean>;
  downloadToCache(url: string, filename: string): Promise<string>;
  saveFileToGallery(fileUri: string): Promise<void>;
}

export interface WallpaperControllerDeps {
  nativeBridge: NativeWallpaperBridge | null;
  mediaBridge: DeviceMediaBridge;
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
  saveArtworkToDevice(artwork: Artwork): Promise<SaveArtworkResult>;
  syncRotationQueue(artworks: Artwork[]): Promise<boolean>;
  scheduleDailyRotation(config: DailyScheduleConfig): Promise<ScheduleStatus>;
  getRotationStatus(fallbackConfig?: DailyScheduleConfig): Promise<ScheduleStatus>;
  runDailyRotationNow(): Promise<RunDailyRotationResult | null>;
}

function resolveCollectionFallbackQuery(
  collection: DailyScheduleConfig['collection']
): string {
  if (collection === 'favorites') {
    return '';
  }
  return getCollectionById(collection).aicQuery;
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

function buildSafeCacheFilename(artworkId: string): string {
  const safeSlug = artworkId.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'artwork';
  return `atelier_${safeSlug}.jpg`;
}

export function createWallpaperController(
  deps: WallpaperControllerDeps
): WallpaperController {
  const { nativeBridge, mediaBridge } = deps;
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
        message: `"${artwork.title}" is now set on your ${getDisplayTargetSpec(target).confirmationLabel}.`,
        result,
      };
    },

    async saveArtworkToDevice(artwork: Artwork): Promise<SaveArtworkResult> {
      if (mediaBridge.isWeb()) {
        await mediaBridge.openUrl(artwork.imageUrl);
        return {
          ok: true,
          message: 'Opened full-resolution artwork in a new tab so you can save it.',
        };
      }

      const granted = await mediaBridge.requestGalleryPermission();
      if (!granted) {
        return {
          ok: false,
          message: 'Gallery permission is required to save high-resolution artworks.',
        };
      }

      const filename = buildSafeCacheFilename(artwork.id);
      const localUri = await mediaBridge.downloadToCache(artwork.imageUrl, filename);
      await mediaBridge.saveFileToGallery(localUri);

      return {
        ok: true,
        message: `Saved "${artwork.title}" in high resolution to your Photos.`,
      };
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
      return nativeBridge.scheduleDailyRotationAsync({
        enabled: config.enabled,
        hour: config.hour,
        minute: config.minute,
        target: config.target,
        framing: config.framing,
        showCaption: config.showCaption,
        collection: config.collection,
        fallbackQuery: resolveCollectionFallbackQuery(config.collection),
        wifiOnly: config.wifiOnly,
      });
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
