import assert from 'node:assert/strict';
import test from 'node:test';
import { getCuratedHighlights } from '../../catalog';
import { DEFAULT_SCHEDULE_CONFIG } from '../../rotation/schedule';
import {
  createWallpaperController,
  type ApplyWallpaperPayload,
  type MediaSavePort,
  type NativeWallpaperPort,
} from '../controller';

function createFakeNativePort(supported: boolean): {
  port: NativeWallpaperPort;
  appliedPayloads: ApplyWallpaperPayload[];
} {
  const appliedPayloads: ApplyWallpaperPayload[] = [];
  const port: NativeWallpaperPort = {
    isNativeWallpaperSupported: () => supported,
    async applyWallpaperAsync(payload) {
      appliedPayloads.push(payload);
      return {
        success: true,
        simulated: !supported,
        width: supported ? 1080 : undefined,
        height: supported ? 2400 : undefined,
        appliedAt: '2026-12-22T12:00:00.000Z',
      };
    },
    async syncArtworkQueueAsync() {
      return supported;
    },
    async scheduleDailyRotationAsync(config) {
      return {
        enabled: config.enabled,
        nativeSupported: supported,
        nextRunAt: config.enabled ? '2026-12-23T12:00:00.000Z' : null,
        lastRunAt: null,
        lastArtworkId: null,
        lastArtworkTitle: null,
        lastError: null,
      };
    },
    async cancelDailyRotationAsync() {
      return {
        enabled: false,
        nativeSupported: supported,
        nextRunAt: null,
        lastRunAt: null,
        lastArtworkId: null,
        lastArtworkTitle: null,
        lastError: null,
      };
    },
    async getScheduleStatusAsync() {
      return {
        enabled: true,
        nativeSupported: supported,
        nextRunAt: '2026-12-23T12:00:00.000Z',
        lastRunAt: null,
        lastArtworkId: null,
        lastArtworkTitle: null,
        lastError: null,
      };
    },
    async runDailyRotationNowAsync() {
      return supported
        ? {
            success: true,
            artworkId: 'aic-28560',
            title: 'The Bedroom',
            artist: 'Vincent van Gogh',
            appliedAt: '2026-12-22T12:00:00.000Z',
          }
        : null;
    },
  };
  return { port, appliedPayloads };
}

const fakeMediaPort: MediaSavePort = {
  async saveArtwork(artwork) {
    return { ok: true, message: `Saved ${artwork.title}` };
  },
};

test('wallpaper controller applies artwork natively with full metadata when Android module is available', async () => {
  const { port, appliedPayloads } = createFakeNativePort(true);
  const controller = createWallpaperController(port, fakeMediaPort);
  const [art] = getCuratedHighlights();

  const feedback = await controller.applyArtworkWallpaper({
    artwork: art,
    target: 'lock',
    framing: 'matte',
    showCaption: true,
  });

  assert.equal(feedback.ok, true);
  assert.equal(feedback.simulated, false);
  assert.equal(feedback.title, 'Wallpaper Applied');
  assert.match(feedback.message, /Lock screen/);
  assert.equal(appliedPayloads.length, 1);
  assert.equal(appliedPayloads[0].framing, 'matte');
  assert.equal(appliedPayloads[0].showCaption, true);
});

test('wallpaper controller reports Preview Mode cleanly when native module is absent', async () => {
  const { port } = createFakeNativePort(false);
  const controller = createWallpaperController(port, fakeMediaPort);
  const [art] = getCuratedHighlights();

  const feedback = await controller.applyArtworkWallpaper({
    artwork: art,
    target: 'both',
    framing: 'cover',
    showCaption: false,
  });

  assert.equal(feedback.ok, true);
  assert.equal(feedback.simulated, true);
  assert.equal(feedback.title, 'Preview Mode');

  const status = await controller.scheduleDailyRotation(DEFAULT_SCHEDULE_CONFIG);
  assert.equal(status.nativeSupported, false);
  assert.equal(status.enabled, true);
  assert.ok(status.nextRunAt);
});
