import assert from 'node:assert/strict';
import test from 'node:test';
import { getCollections, getCuratedHighlights, type Artwork } from '../../catalog';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type DailyScheduleConfig,
  type ScheduleStatus,
} from '../../rotation/schedule';
import {
  createWallpaperController,
  type ApplyWallpaperPayload,
  type DeviceMediaBridge,
  type NativeSchedulePayload,
  type NativeWallpaperBridge,
} from '../controller';

interface FakeNativeBridgeHarness {
  bridge: NativeWallpaperBridge;
  appliedPayloads: ApplyWallpaperPayload[];
  syncedQueuePayloads: string[];
  scheduledConfigs: NativeSchedulePayload[];
  statusCalls: number;
  runNowCalls: number;
}

function createFakeNativeBridge(options?: {
  supported?: boolean;
  throwOnSupportCheck?: boolean;
  simulatedApply?: boolean;
}): FakeNativeBridgeHarness {
  const supported = options?.supported ?? true;
  const appliedPayloads: ApplyWallpaperPayload[] = [];
  const syncedQueuePayloads: string[] = [];
  const scheduledConfigs: NativeSchedulePayload[] = [];
  let statusCalls = 0;
  let runNowCalls = 0;

  const bridge: NativeWallpaperBridge = {
    isNativeWallpaperSupported() {
      if (options?.throwOnSupportCheck) {
        throw new Error('Native probe crashed');
      }
      return supported;
    },
    async applyWallpaperAsync(payload) {
      appliedPayloads.push(payload);
      return {
        success: true,
        simulated: options?.simulatedApply ?? false,
        width: options?.simulatedApply ? undefined : 1080,
        height: options?.simulatedApply ? undefined : 2400,
        appliedAt: '2026-12-23T12:00:00.000Z',
      };
    },
    async syncArtworkQueueAsync(artworksJson) {
      syncedQueuePayloads.push(artworksJson);
      return true;
    },
    async scheduleDailyRotationAsync(config): Promise<ScheduleStatus> {
      scheduledConfigs.push(config);
      return {
        enabled: config.enabled,
        nativeSupported: true,
        nextRunAt: config.enabled ? '2026-12-24T07:00:00.000Z' : null,
        lastRunAt: '2026-12-23T07:00:00.000Z',
        lastArtworkId: 'aic-28560',
        lastArtworkTitle: 'The Bedroom',
        lastError: null,
      };
    },
    async getScheduleStatusAsync(): Promise<ScheduleStatus> {
      statusCalls += 1;
      return {
        enabled: true,
        nativeSupported: true,
        nextRunAt: '2026-12-24T07:00:00.000Z',
        lastRunAt: '2026-12-23T07:00:00.000Z',
        lastArtworkId: 'aic-28560',
        lastArtworkTitle: 'The Bedroom',
        lastError: null,
      };
    },
    async runDailyRotationNowAsync() {
      runNowCalls += 1;
      return {
        success: true,
        artworkId: 'aic-28560',
        title: 'The Bedroom',
        artist: 'Vincent van Gogh',
        appliedAt: '2026-12-23T12:05:00.000Z',
      };
    },
  };

  return {
    bridge,
    appliedPayloads,
    syncedQueuePayloads,
    scheduledConfigs,
    get statusCalls() {
      return statusCalls;
    },
    get runNowCalls() {
      return runNowCalls;
    },
  };
}

interface FakeMediaBridgeHarness {
  bridge: DeviceMediaBridge;
  openedUrls: string[];
  permissionRequests: number;
  downloads: Array<{ url: string; filename: string }>;
  savedFileUris: string[];
}

function createFakeMediaBridge(options?: {
  isWeb?: boolean;
  permissionGranted?: boolean;
  downloadError?: Error;
}): FakeMediaBridgeHarness {
  const isWeb = options?.isWeb ?? false;
  const permissionGranted = options?.permissionGranted ?? true;
  const openedUrls: string[] = [];
  let permissionRequests = 0;
  const downloads: Array<{ url: string; filename: string }> = [];
  const savedFileUris: string[] = [];

  const bridge: DeviceMediaBridge = {
    isWeb: () => isWeb,
    async openUrl(url) {
      openedUrls.push(url);
    },
    async requestGalleryPermission() {
      permissionRequests += 1;
      return permissionGranted;
    },
    async downloadToCache(url, filename) {
      downloads.push({ url, filename });
      if (options?.downloadError) {
        throw options.downloadError;
      }
      return `file:///cache/${filename}`;
    },
    async saveFileToGallery(fileUri) {
      savedFileUris.push(fileUri);
    },
  };

  return {
    bridge,
    openedUrls,
    get permissionRequests() {
      return permissionRequests;
    },
    downloads,
    savedFileUris,
  };
}

function makeSyntheticArtworks(count: number): Artwork[] {
  const [sampleArtwork] = getCuratedHighlights();
  return Array.from({ length: count }, (_, index) => ({
    ...sampleArtwork,
    id: `museum-${index + 1}`,
    title: `Artwork ${index + 1}`,
    artist: `Artist ${index + 1}`,
    date: `${1800 + index}`,
    imageUrl: `https://example.org/art/${index + 1}.jpg`,
    dominantColor: '#123456',
  }));
}

test('applies Artwork natively with full metadata and Display Target confirmation copy', async () => {
  const nativeHarness = createFakeNativeBridge({ supported: true });
  const mediaHarness = createFakeMediaBridge();
  const controller = createWallpaperController({
    nativeBridge: nativeHarness.bridge,
    mediaBridge: mediaHarness.bridge,
  });
  const [artwork] = getCuratedHighlights();

  assert.equal(controller.isNativeWallpaperSupported(), true);

  const lockFeedback = await controller.applyArtworkWallpaper({
    artwork,
    target: 'lock',
    framing: 'matte',
    showCaption: true,
  });
  assert.equal(lockFeedback.ok, true);
  assert.equal(lockFeedback.simulated, false);
  assert.equal(lockFeedback.title, 'Wallpaper Applied');
  assert.equal(lockFeedback.message, `"${artwork.title}" is now set on your Lock screen.`);
  assert.deepEqual(nativeHarness.appliedPayloads[0], {
    artworkId: artwork.id,
    imageUrl: artwork.imageUrl,
    target: 'lock',
    framing: 'matte',
    showCaption: true,
    title: artwork.title,
    artist: artwork.artist,
    date: artwork.date,
    matteColor: artwork.dominantColor,
  });

  const homeFeedback = await controller.applyArtworkWallpaper({
    artwork,
    target: 'home',
    framing: 'cover',
    showCaption: false,
  });
  assert.equal(homeFeedback.message, `"${artwork.title}" is now set on your Home screen.`);

  const bothFeedback = await controller.applyArtworkWallpaper({
    artwork,
    target: 'both',
    framing: 'blur',
    showCaption: false,
  });
  assert.equal(
    bothFeedback.message,
    `"${artwork.title}" is now set on your Home & Lock screen.`
  );
});

test('degrades all wallpaper and Daily Rotation operations cleanly to Preview Mode when native bridge is null', async () => {
  const fixedNow = new Date(2026, 11, 23, 6, 30, 0, 0);
  const expectedNextSameDay = new Date(2026, 11, 23, 7, 0, 0, 0).toISOString();
  const expectedNextFollowingDay = new Date(2026, 11, 24, 6, 0, 0, 0).toISOString();
  const mediaHarness = createFakeMediaBridge();

  const controller = createWallpaperController({
    nativeBridge: null,
    mediaBridge: mediaHarness.bridge,
    now: () => fixedNow,
  });
  const [artwork] = getCuratedHighlights();

  assert.equal(controller.isNativeWallpaperSupported(), false);

  const feedback = await controller.applyArtworkWallpaper({
    artwork,
    target: 'both',
    framing: 'cover',
    showCaption: false,
  });
  assert.equal(feedback.ok, true);
  assert.equal(feedback.simulated, true);
  assert.equal(feedback.title, 'Preview Mode');
  assert.equal(feedback.result?.simulated, true);
  assert.equal(feedback.result?.appliedAt, fixedNow.toISOString());

  assert.equal(await controller.syncRotationQueue([artwork]), false);

  const enabledStatus = await controller.scheduleDailyRotation({
    ...DEFAULT_SCHEDULE_CONFIG,
    enabled: true,
    hour: 7,
    minute: 0,
  });
  assert.deepEqual(enabledStatus, {
    enabled: true,
    nativeSupported: false,
    nextRunAt: expectedNextSameDay,
    lastRunAt: null,
    lastArtworkId: null,
    lastArtworkTitle: null,
    lastError: null,
  });

  const pausedStatus = await controller.scheduleDailyRotation({
    ...DEFAULT_SCHEDULE_CONFIG,
    enabled: false,
  });
  assert.equal(pausedStatus.enabled, false);
  assert.equal(pausedStatus.nativeSupported, false);
  assert.equal(pausedStatus.nextRunAt, null);

  const fallbackEnabledStatus = await controller.getRotationStatus({
    ...DEFAULT_SCHEDULE_CONFIG,
    enabled: true,
    hour: 6,
    minute: 0,
  });
  assert.equal(fallbackEnabledStatus.enabled, true);
  assert.equal(fallbackEnabledStatus.nativeSupported, false);
  assert.equal(fallbackEnabledStatus.nextRunAt, expectedNextFollowingDay);

  const fallbackDisabledStatus = await controller.getRotationStatus({
    ...DEFAULT_SCHEDULE_CONFIG,
    enabled: false,
  });
  assert.equal(fallbackDisabledStatus.enabled, false);
  assert.equal(fallbackDisabledStatus.nativeSupported, false);
  assert.equal(fallbackDisabledStatus.nextRunAt, null);

  const fallbackEmptyStatus = await controller.getRotationStatus();
  assert.equal(fallbackEmptyStatus.enabled, false);
  assert.equal(fallbackEmptyStatus.nativeSupported, false);
  assert.equal(fallbackEmptyStatus.nextRunAt, null);

  assert.equal(await controller.runDailyRotationNow(), null);
});

test('falls back consistently to Preview Mode without calling native async methods when support probe throws or returns false', async () => {
  const throwingHarness = createFakeNativeBridge({ throwOnSupportCheck: true });
  const unsupportedHarness = createFakeNativeBridge({ supported: false });
  const mediaHarness = createFakeMediaBridge();
  const [artwork] = getCuratedHighlights();

  for (const harness of [throwingHarness, unsupportedHarness]) {
    const controller = createWallpaperController({
      nativeBridge: harness.bridge,
      mediaBridge: mediaHarness.bridge,
      now: () => new Date('2026-12-23T10:00:00.000Z'),
    });

    assert.equal(controller.isNativeWallpaperSupported(), false);

    const feedback = await controller.applyArtworkWallpaper({
      artwork,
      target: 'both',
      framing: 'cover',
      showCaption: false,
    });
    assert.equal(feedback.simulated, true);
    assert.equal(await controller.syncRotationQueue([artwork]), false);
    const scheduled = await controller.scheduleDailyRotation(DEFAULT_SCHEDULE_CONFIG);
    assert.equal(scheduled.nativeSupported, false);
    const status = await controller.getRotationStatus(DEFAULT_SCHEDULE_CONFIG);
    assert.equal(status.nativeSupported, false);
    assert.equal(await controller.runDailyRotationNow(), null);

    assert.equal(harness.appliedPayloads.length, 0);
    assert.equal(harness.syncedQueuePayloads.length, 0);
    assert.equal(harness.scheduledConfigs.length, 0);
    assert.equal(harness.statusCalls, 0);
    assert.equal(harness.runNowCalls, 0);
  }
});

test('reports Preview Mode feedback if native apply explicitly returns simulated result', async () => {
  const nativeHarness = createFakeNativeBridge({ supported: true, simulatedApply: true });
  const mediaHarness = createFakeMediaBridge();
  const controller = createWallpaperController({
    nativeBridge: nativeHarness.bridge,
    mediaBridge: mediaHarness.bridge,
  });
  const [artwork] = getCuratedHighlights();

  const feedback = await controller.applyArtworkWallpaper({
    artwork,
    target: 'home',
    framing: 'cover',
    showCaption: false,
  });

  assert.equal(feedback.ok, true);
  assert.equal(feedback.simulated, true);
  assert.equal(feedback.title, 'Preview Mode');
  assert.equal(feedback.result?.appliedAt, '2026-12-23T12:00:00.000Z');
});

test('compacts and caps Rotation Queue JSON to 45 works when syncing natively', async () => {
  const nativeHarness = createFakeNativeBridge({ supported: true });
  const mediaHarness = createFakeMediaBridge();
  const controller = createWallpaperController({
    nativeBridge: nativeHarness.bridge,
    mediaBridge: mediaHarness.bridge,
  });

  const artworks = makeSyntheticArtworks(60);
  const synced = await controller.syncRotationQueue(artworks);

  assert.equal(synced, true);
  assert.equal(nativeHarness.syncedQueuePayloads.length, 1);

  const parsed = JSON.parse(nativeHarness.syncedQueuePayloads[0]) as Record<string, unknown>[];
  assert.equal(parsed.length, 45);
  assert.deepEqual(parsed[0], {
    id: 'museum-1',
    title: 'Artwork 1',
    artist: 'Artist 1',
    date: '1800',
    imageUrl: 'https://example.org/art/1.jpg',
    dominantColor: '#123456',
  });
  assert.equal(parsed[44].id, 'museum-45');

  const syncedEmpty = await controller.syncRotationQueue([]);
  assert.equal(syncedEmpty, true);
  assert.equal(nativeHarness.syncedQueuePayloads[1], '[]');
});

test('delegates Daily Rotation schedule, status, and immediate run to native bridge when supported', async () => {
  const nativeHarness = createFakeNativeBridge({ supported: true });
  const mediaHarness = createFakeMediaBridge();
  const controller = createWallpaperController({
    nativeBridge: nativeHarness.bridge,
    mediaBridge: mediaHarness.bridge,
  });

  const enabledConfig: DailyScheduleConfig = {
    ...DEFAULT_SCHEDULE_CONFIG,
    enabled: true,
    wifiOnly: false,
    preferPortrait: true,
  };
  const enabledScheduled = await controller.scheduleDailyRotation(enabledConfig);
  assert.equal(enabledScheduled.enabled, true);
  assert.equal(enabledScheduled.nativeSupported, true);

  const pauseConfig: DailyScheduleConfig = {
    ...DEFAULT_SCHEDULE_CONFIG,
    enabled: false,
    wifiOnly: true,
    preferPortrait: false,
  };
  const scheduled = await controller.scheduleDailyRotation(pauseConfig);
  assert.equal(scheduled.enabled, false);
  assert.equal(scheduled.nativeSupported, true);
  assert.deepEqual(nativeHarness.scheduledConfigs, [
    {
      enabled: true,
      hour: enabledConfig.hour,
      minute: enabledConfig.minute,
      target: enabledConfig.target,
      framing: enabledConfig.framing,
      showCaption: enabledConfig.showCaption,
      collection: enabledConfig.collection,
      fallbackQuery: 'Van Gogh Monet Seurat Hokusai Hopper Cassatt Renoir',
      wifiOnly: false,
    },
    {
      enabled: false,
      hour: pauseConfig.hour,
      minute: pauseConfig.minute,
      target: pauseConfig.target,
      framing: pauseConfig.framing,
      showCaption: pauseConfig.showCaption,
      collection: pauseConfig.collection,
      fallbackQuery: 'Van Gogh Monet Seurat Hokusai Hopper Cassatt Renoir',
      wifiOnly: true,
    },
  ]);

  const status = await controller.getRotationStatus(pauseConfig);
  assert.equal(nativeHarness.statusCalls, 1);
  assert.equal(status.nativeSupported, true);
  assert.equal(status.lastArtworkId, 'aic-28560');

  const rotated = await controller.runDailyRotationNow();
  assert.equal(nativeHarness.runNowCalls, 1);
  assert.deepEqual(rotated, {
    success: true,
    artworkId: 'aic-28560',
    title: 'The Bedroom',
    artist: 'Vincent van Gogh',
    appliedAt: '2026-12-23T12:05:00.000Z',
  });
});

test('projects canonical AIC fallbackQuery for all 7 Curated Collections and empty fallbackQuery for Favorites', async () => {
  const nativeHarness = createFakeNativeBridge({ supported: true });
  const mediaHarness = createFakeMediaBridge();
  const controller = createWallpaperController({
    nativeBridge: nativeHarness.bridge,
    mediaBridge: mediaHarness.bridge,
  });

  const expectedFallbackQueries: Record<string, string> = {
    masterpieces: 'Van Gogh Monet Seurat Hokusai Hopper Cassatt Renoir',
    impressionism: 'Impressionism Monet Renoir Degas Pissarro Sisley',
    ukiyoe: 'Hokusai Hiroshige woodblock print Japan',
    renaissance: 'Renaissance Baroque Rembrandt El Greco Botticelli',
    landscapes: 'landscape painting seascape mountains sky',
    portraits: 'portrait painting oil on canvas',
    modern: 'Kandinsky Modigliani Cezanne Gauguin Klimt abstract',
  };

  const curatedCollections = getCollections();
  assert.equal(curatedCollections.length, 7);

  for (const collection of curatedCollections) {
    await controller.scheduleDailyRotation({
      ...DEFAULT_SCHEDULE_CONFIG,
      collection: collection.id,
    });
    const projected = nativeHarness.scheduledConfigs.at(-1);
    assert.equal(projected?.collection, collection.id);
    assert.equal(projected?.fallbackQuery, expectedFallbackQueries[collection.id]);
  }

  await controller.scheduleDailyRotation({
    ...DEFAULT_SCHEDULE_CONFIG,
    collection: 'favorites',
  });
  const favoritesProjected = nativeHarness.scheduledConfigs.at(-1);
  assert.equal(favoritesProjected?.collection, 'favorites');
  assert.equal(favoritesProjected?.fallbackQuery, '');
});

test('saves Artwork on Web by opening full-resolution URL in a new tab without touching gallery permissions or cache', async () => {
  const mediaHarness = createFakeMediaBridge({ isWeb: true });
  const controller = createWallpaperController({
    nativeBridge: null,
    mediaBridge: mediaHarness.bridge,
  });
  const [artwork] = getCuratedHighlights();

  const result = await controller.saveArtworkToDevice(artwork);

  assert.deepEqual(result, {
    ok: true,
    message: 'Opened full-resolution artwork in a new tab so you can save it.',
  });
  assert.deepEqual(mediaHarness.openedUrls, [artwork.imageUrl]);
  assert.equal(mediaHarness.permissionRequests, 0);
  assert.equal(mediaHarness.downloads.length, 0);
  assert.equal(mediaHarness.savedFileUris.length, 0);
});

test('returns permission-required failure without downloading when native gallery permission is denied', async () => {
  const mediaHarness = createFakeMediaBridge({ isWeb: false, permissionGranted: false });
  const controller = createWallpaperController({
    nativeBridge: null,
    mediaBridge: mediaHarness.bridge,
  });
  const [artwork] = getCuratedHighlights();

  const result = await controller.saveArtworkToDevice(artwork);

  assert.deepEqual(result, {
    ok: false,
    message: 'Gallery permission is required to save high-resolution artworks.',
  });
  assert.equal(mediaHarness.permissionRequests, 1);
  assert.equal(mediaHarness.openedUrls.length, 0);
  assert.equal(mediaHarness.downloads.length, 0);
  assert.equal(mediaHarness.savedFileUris.length, 0);
});

test('sanitizes Artwork identifier, downloads to cache, and saves to Photos when native gallery permission is granted', async () => {
  const mediaHarness = createFakeMediaBridge({ isWeb: false, permissionGranted: true });
  const controller = createWallpaperController({
    nativeBridge: null,
    mediaBridge: mediaHarness.bridge,
  });
  const [sampleArtwork] = getCuratedHighlights();
  const artwork: Artwork = {
    ...sampleArtwork,
    id: 'met/2026:123?v=2#raw',
    title: 'Water Lilies',
  };

  const result = await controller.saveArtworkToDevice(artwork);

  assert.deepEqual(result, {
    ok: true,
    message: 'Saved "Water Lilies" in high resolution to your Photos.',
  });
  assert.equal(mediaHarness.permissionRequests, 1);
  assert.deepEqual(mediaHarness.downloads, [
    {
      url: artwork.imageUrl,
      filename: 'atelier_met_2026_123_v_2_raw.jpg',
    },
  ]);
  assert.deepEqual(mediaHarness.savedFileUris, [
    'file:///cache/atelier_met_2026_123_v_2_raw.jpg',
  ]);
});

test('falls back to a safe non-empty cache filename when Artwork identifier is blank', async () => {
  const mediaHarness = createFakeMediaBridge({ isWeb: false, permissionGranted: true });
  const controller = createWallpaperController({
    nativeBridge: null,
    mediaBridge: mediaHarness.bridge,
  });
  const [sampleArtwork] = getCuratedHighlights();

  await controller.saveArtworkToDevice({
    ...sampleArtwork,
    id: '   ',
  });

  assert.equal(mediaHarness.downloads[0].filename, 'atelier_artwork.jpg');
  assert.equal(mediaHarness.savedFileUris[0], 'file:///cache/atelier_artwork.jpg');
});

test('propagates download failures without saving to Photos', async () => {
  const mediaHarness = createFakeMediaBridge({
    isWeb: false,
    permissionGranted: true,
    downloadError: new Error('Network offline'),
  });
  const controller = createWallpaperController({
    nativeBridge: null,
    mediaBridge: mediaHarness.bridge,
  });
  const [artwork] = getCuratedHighlights();

  await assert.rejects(() => controller.saveArtworkToDevice(artwork), /Network offline/);
  assert.equal(mediaHarness.permissionRequests, 1);
  assert.equal(mediaHarness.downloads.length, 1);
  assert.equal(mediaHarness.savedFileUris.length, 0);
});
