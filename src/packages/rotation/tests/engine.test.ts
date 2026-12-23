import assert from 'node:assert/strict';
import test from 'node:test';
import { getCuratedHighlights, type Artwork } from '../../catalog';
import { createRotationEngine } from '../engine';
import { DEFAULT_SCHEDULE_CONFIG } from '../schedule';
import { createFakeCatalog, createFakeWallpaper, createMemoryKv } from './fakes';

test('bootstrap loads persisted state, expires stale Today Masterpiece on next calendar day, and notifies subscribers', async () => {
  const highlights = getCuratedHighlights();
  const staleArt = highlights[0];
  const freshPool = [highlights[2], highlights[3]];

  const kv = createMemoryKv({
    'atelier:favorites:v1': JSON.stringify([highlights[1]]),
    'atelier:schedule:v1': JSON.stringify({ hour: 9, wifiOnly: true }),
    'atelier:today:v1': JSON.stringify({
      dateKey: '2026-12-22',
      artwork: staleArt,
    }),
  });

  const catalog = createFakeCatalog({
    fetchArtworks: async () => freshPool,
  });
  const wallpaper = createFakeWallpaper({ nativeSupported: false });

  const engine = createRotationEngine({
    catalog,
    kv,
    wallpaper,
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  let notifications = 0;
  const unsubscribe = engine.subscribe(() => {
    notifications += 1;
  });

  await engine.bootstrap();
  unsubscribe();

  const snap = engine.getSnapshot();
  assert.equal(snap.ready, true);
  assert.ok(notifications > 0);
  assert.equal(snap.favorites.length, 1);
  assert.equal(snap.favorites[0].id, highlights[1].id);
  assert.equal(snap.schedule.hour, 9);
  assert.equal(snap.schedule.wifiOnly, true);
  assert.equal(snap.schedule.framing, DEFAULT_SCHEDULE_CONFIG.framing);
  // Stale day expired, so Today's Masterpiece was picked from the fresh pool
  assert.ok(freshPool.some((a) => a.id === snap.todayArtwork.id));
  assert.equal(wallpaper.syncedQueues.length, 1);
  assert.deepEqual(
    wallpaper.syncedQueues[0].map((a) => a.id),
    freshPool.map((a) => a.id)
  );
});

test('bootstrap falls back to bundled Curated Highlights and still syncs Rotation Queue when museums are offline', async () => {
  const highlights = getCuratedHighlights();
  const kv = createMemoryKv();
  const catalog = createFakeCatalog({
    fetchArtworks: async () => {
      throw new Error('Network offline');
    },
  });
  const wallpaper = createFakeWallpaper({ nativeSupported: true });

  const engine = createRotationEngine({
    catalog,
    kv,
    wallpaper,
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await engine.bootstrap();

  const snap = engine.getSnapshot();
  assert.equal(snap.ready, true);
  assert.equal(snap.dailyPool.length, highlights.length);
  assert.equal(wallpaper.syncedQueues.length, 1);
  assert.equal(wallpaper.syncedQueues[0].length, highlights.length);
  assert.equal(wallpaper.scheduledConfigs.length, 1);
});

test('bootstrap reconciles a newer native Android Daily Rotation run into Today Masterpiece and Wallpaper History', async () => {
  const highlights = getCuratedHighlights();
  const backgroundArt: Artwork = {
    ...highlights[4],
    id: 'aic-bg-999',
    title: 'Background Applied Masterpiece',
  };

  const kv = createMemoryKv();
  const catalog = createFakeCatalog({
    fetchArtworks: async () => [highlights[0], backgroundArt],
  });
  const wallpaper = createFakeWallpaper({
    nativeSupported: true,
    initialStatus: {
      lastArtworkId: backgroundArt.id,
      lastArtworkTitle: backgroundArt.title,
      lastRunAt: '2026-12-23T07:00:00.000Z',
    },
  });

  const engine = createRotationEngine({
    catalog,
    kv,
    wallpaper,
    now: () => new Date(2026, 11, 23, 8, 15, 0),
  });

  await engine.bootstrap();

  const snap = engine.getSnapshot();
  assert.equal(snap.todayArtwork.id, backgroundArt.id);
  assert.equal(snap.history[0]?.artwork.id, backgroundArt.id);
  assert.equal(snap.history[0]?.source, 'daily_auto');
  assert.equal(snap.history[0]?.appliedAt, '2026-12-23T07:00:00.000Z');
});
