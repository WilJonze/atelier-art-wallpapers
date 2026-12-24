import { getCuratedHighlights, type Artwork, type FetchArtworksParams } from '../../catalog';
import type {
  DailyScheduleConfig,
  FramingMode,
  ScheduleStatus,
  WallpaperTarget,
} from '../schedule';
import type {
  KeyValueStore,
  RotationCatalogPort,
  RotationWallpaperPort,
} from '../engine';

export interface AppliedCall {
  artworkId: string;
  target: WallpaperTarget;
  framing: FramingMode;
  showCaption: boolean;
}

export function createMemoryKv(initial: Record<string, string> = {}): KeyValueStore & {
  dump(): Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

export function createFakeCatalog(options: {
  highlights?: Artwork[];
  fetchArtworks?: (params: FetchArtworksParams) => Promise<Artwork[]>;
  lookupArtworks?: Artwork[];
  rememberFetched?: boolean;
} = {}): RotationCatalogPort & { calls: FetchArtworksParams[] } {
  const highlights = options.highlights ?? getCuratedHighlights();
  const rememberFetched = options.rememberFetched ?? true;
  const calls: FetchArtworksParams[] = [];
  const knownById = new Map<string, Artwork>();
  for (const artwork of [...highlights, ...(options.lookupArtworks ?? [])]) {
    knownById.set(artwork.id, artwork);
  }

  return {
    calls,
    getCuratedHighlights: () => [...highlights],
    getArtworkById: (artworkId: string) => knownById.get(artworkId.trim()),
    async fetchArtworks(params) {
      calls.push(params);
      const results = options.fetchArtworks
        ? await options.fetchArtworks(params)
        : [...highlights];
      if (rememberFetched) {
        for (const artwork of results) {
          knownById.set(artwork.id, artwork);
        }
      }
      return results;
    },
  };
}

export function createFakeWallpaper(options: {
  nativeSupported?: boolean;
  initialStatus?: Partial<ScheduleStatus>;
  nativeRotationResult?: {
    artworkId: string;
    title: string;
    artist: string;
    appliedAt: string;
  } | null;
} = {}): RotationWallpaperPort & {
  syncedQueues: Artwork[][];
  scheduledConfigs: DailyScheduleConfig[];
  appliedCalls: AppliedCall[];
} {
  const nativeSupported = options.nativeSupported ?? false;
  const syncedQueues: Artwork[][] = [];
  const scheduledConfigs: DailyScheduleConfig[] = [];
  const appliedCalls: AppliedCall[] = [];

  let status: ScheduleStatus = {
    enabled: true,
    nativeSupported,
    nextRunAt: '2026-12-24T12:00:00.000Z',
    lastRunAt: null,
    lastArtworkId: null,
    lastArtworkTitle: null,
    lastError: null,
    ...options.initialStatus,
  };

  return {
    syncedQueues,
    scheduledConfigs,
    appliedCalls,
    isNativeWallpaperSupported: () => nativeSupported,
    async applyArtworkWallpaper(params) {
      appliedCalls.push({
        artworkId: params.artwork.id,
        target: params.target,
        framing: params.framing,
        showCaption: params.showCaption,
      });
      const appliedAt = '2026-12-23T09:00:00.000Z';
      status = {
        ...status,
        lastRunAt: appliedAt,
        lastArtworkId: params.artwork.id,
        lastArtworkTitle: params.artwork.title,
      };
      return {
        ok: true,
        simulated: !nativeSupported,
        title: nativeSupported ? 'Wallpaper Applied' : 'Preview Mode',
        message: `Applied ${params.artwork.title}`,
        result: { success: true, simulated: !nativeSupported, appliedAt },
      };
    },
    async syncRotationQueue(artworks) {
      syncedQueues.push(artworks);
      return nativeSupported;
    },
    async scheduleDailyRotation(config) {
      scheduledConfigs.push(config);
      status = {
        ...status,
        enabled: config.enabled,
        nextRunAt: config.enabled ? '2026-12-24T12:00:00.000Z' : null,
      };
      return status;
    },
    async getRotationStatus() {
      return status;
    },
    async runDailyRotationNow() {
      if (!nativeSupported) return null;
      if (options.nativeRotationResult === null) return null;
      const res = options.nativeRotationResult ?? {
        artworkId: getCuratedHighlights()[1].id,
        title: getCuratedHighlights()[1].title,
        artist: getCuratedHighlights()[1].artist,
        appliedAt: '2026-12-23T07:00:00.000Z',
      };
      status = {
        ...status,
        lastRunAt: res.appliedAt,
        lastArtworkId: res.artworkId,
        lastArtworkTitle: res.title,
      };
      return { success: true, ...res };
    },
  };
}
