import assert from 'node:assert/strict';
import test from 'node:test';
import { getCuratedHighlights, type Artwork } from '../../catalog';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type DailyScheduleConfig,
  type ScheduleStatus,
} from '../../rotation/schedule';
import {
  createWallpaperController,
  type ApplyWallpaperPayload,
  type MediaSavePort,
  type NativeWallpaperBridge,
} from '../controller';

interface FakeNativeBridgeHarness {
  bridge: NativeWallpaperBridge;
  appliedPayloads: ApplyWallpaperPayload[];
  syncedQueuePayloads: string[];
  scheduledConfigs: DailyScheduleConfig[];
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
  const scheduledConfigs: DailyScheduleConfig[] = [];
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

const fakeMediaPort: MediaSavePort = {
  async saveArtwork(artwork) {
    return { ok: true, message: `Saved ${artwork.title}` };
  },
};

function makeSyntheticArtworks(count: number): Artwork[] {
  const [template] = getCuratedHighlights();
  return Array.from({ length: count }, (_, index) => ({
    ...template,
    id: `museum-${index + 1}`,
    title: `Artwork ${index + 1}`,
    artist: `Artist ${index + 1}`,
    date: `${1800 + index}`,
    imageUrl: `https://example.org/art/${index + 1}.jpg`,
    dominantColor: '#123456',
  }));
}

test('applies Artwork natively with full metadata and Display Target confirmation copy', async () => {
  const harness = createFakeNativeBridge({ supported: true });
  const controller = createWallpaperController({
    nativeBridge: harness.bridge,
    mediaPort: fakeMediaPort,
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
  assert.deepEqual(harness.appliedPayloads[0], {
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

  const controller = createWallpaperController({
    nativeBridge: null,
    mediaPort: fakeMediaPort,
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

  const fallbackEmptyStatus = await controller.getRotationStatus();
  assert.equal(fallbackEmptyStatus.enabled, false);
  assert.equal(fallbackEmptyStatus.nativeSupported, false);
  assert.equal(fallbackEmptyStatus.nextRunAt, null);

  assert.equal(await controller.runDailyRotationNow(), null);
});

test('falls back consistently to Preview Mode without calling native async methods when support probe throws or returns false', async () => {
  const throwingHarness = createFakeNativeBridge({ throwOnSupportCheck: true });
  const unsupportedHarness = createFakeNativeBridge({ supported: false });
  const [artwork] = getCuratedHighlights();

  for (const harness of [throwingHarness, unsupportedHarness]) {
    const controller = createWallpaperController({
      nativeBridge: harness.bridge,
      mediaPort: fakeMediaPort,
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
  const harness = createFakeNativeBridge({ supported: true, simulatedApply: true });
  const controller = createWallpaperController({
    nativeBridge: harness.bridge,
    mediaPort: fakeMediaPort,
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
  const harness = createFakeNativeBridge({ supported: true });
  const controller = createWallpaperController({
    nativeBridge: harness.bridge,
    mediaPort: fakeMediaPort,
  });

  const artworks = makeSyntheticArtworks(60);
  const synced = await controller.syncRotationQueue(artworks);

  assert.equal(synced, true);
  assert.equal(harness.syncedQueuePayloads.length, 1);

  const parsed = JSON.parse(harness.syncedQueuePayloads[0]) as Record<string, unknown>[];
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
});

test('delegates Daily Rotation schedule, status, and immediate run to native bridge when supported', async () => {
  const harness = createFakeNativeBridge({ supported: true });
  const controller = createWallpaperController({
    nativeBridge: harness.bridge,
    mediaPort: fakeMediaPort,
  });

  const pauseConfig: DailyScheduleConfig = {
    ...DEFAULT_SCHEDULE_CONFIG,
    enabled: false,
    wifiOnly: true,
  };
  const scheduled = await controller.scheduleDailyRotation(pauseConfig);
  assert.equal(scheduled.enabled, false);
  assert.equal(scheduled.nativeSupported, true);
  assert.deepEqual(harness.scheduledConfigs, [pauseConfig]);

  const status = await controller.getRotationStatus(pauseConfig);
  assert.equal(harness.statusCalls, 1);
  assert.equal(status.nativeSupported, true);
  assert.equal(status.lastArtworkId, 'aic-28560');

  const rotated = await controller.runDailyRotationNow();
  assert.equal(harness.runNowCalls, 1);
  assert.deepEqual(rotated, {
    success: true,
    artworkId: 'aic-28560',
    title: 'The Bedroom',
    artist: 'Vincent van Gogh',
    appliedAt: '2026-12-23T12:05:00.000Z',
  });
});
