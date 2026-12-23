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

test('rapid toggleFavorite updates state synchronously and persists exact final Favorites', async () => {
  const highlights = getCuratedHighlights();
  const kv = createMemoryKv();
  const engine = createRotationEngine({
    catalog: createFakeCatalog(),
    kv,
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await engine.bootstrap();

  // Fire three overlapping toggles without awaiting between them
  const p1 = engine.toggleFavorite(highlights[0]);
  const p2 = engine.toggleFavorite(highlights[1]);
  const p3 = engine.toggleFavorite(highlights[0]); // removes highlights[0]
  await Promise.all([p1, p2, p3]);

  assert.equal(engine.isFavorite(highlights[0].id), false);
  assert.equal(engine.isFavorite(highlights[1].id), true);
  assert.deepEqual(
    engine.getSnapshot().favorites.map((a) => a.id),
    [highlights[1].id]
  );

  const persisted = JSON.parse(kv.dump()['atelier:favorites:v1']) as Artwork[];
  assert.deepEqual(
    persisted.map((a) => a.id),
    [highlights[1].id]
  );
});

test('removing the last Favorite reverts schedule.collection from favorites to masterpieces and resyncs Rotation Queue', async () => {
  const highlights = getCuratedHighlights();
  const fav = highlights[2];
  const museumPool = [highlights[0], highlights[1]];

  const kv = createMemoryKv({
    'atelier:favorites:v1': JSON.stringify([fav]),
    'atelier:schedule:v1': JSON.stringify({
      ...DEFAULT_SCHEDULE_CONFIG,
      collection: 'favorites',
    }),
  });

  const wallpaper = createFakeWallpaper({ nativeSupported: true });
  const engine = createRotationEngine({
    catalog: createFakeCatalog({ fetchArtworks: async () => museumPool }),
    kv,
    wallpaper,
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await engine.bootstrap();
  assert.equal(engine.getSnapshot().schedule.collection, 'favorites');
  wallpaper.syncedQueues.length = 0;
  wallpaper.scheduledConfigs.length = 0;

  // Unfavorite the last saved Artwork
  await engine.toggleFavorite(fav);

  assert.equal(engine.getSnapshot().favorites.length, 0);
  assert.equal(engine.getSnapshot().schedule.collection, 'masterpieces');

  const persistedSchedule = JSON.parse(kv.dump()['atelier:schedule:v1']);
  assert.equal(persistedSchedule.collection, 'masterpieces');

  assert.equal(wallpaper.syncedQueues.length, 1);
  assert.deepEqual(
    wallpaper.syncedQueues[0].map((a) => a.id),
    museumPool.map((a) => a.id)
  );
  assert.equal(wallpaper.scheduledConfigs.length, 1);
  assert.equal(wallpaper.scheduledConfigs[0].collection, 'masterpieces');
});

test('setTodayArtwork prevents late background hydration from clobbering user pick', async () => {
  const highlights = getCuratedHighlights();
  const pinnedArt = highlights[5];
  const lateHydrationPool = [highlights[2], highlights[3]];

  let resolveFetch!: (artworks: Artwork[]) => void;
  const catalog = createFakeCatalog({
    fetchArtworks: () =>
      new Promise<Artwork[]>((resolve) => {
        resolveFetch = resolve;
      }),
  });

  const kv = createMemoryKv();
  const engine = createRotationEngine({
    catalog,
    kv,
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  const bootstrapPromise = engine.bootstrap();
  // Wait for initial storage load so fetchArtworks is in flight
  await new Promise((r) => setTimeout(r, 15));

  await engine.setTodayArtwork(pinnedArt);
  resolveFetch(lateHydrationPool);
  await bootstrapPromise;

  assert.equal(engine.getSnapshot().todayArtwork.id, pinnedArt.id);
  const persistedToday = JSON.parse(kv.dump()['atelier:today:v1']);
  assert.equal(persistedToday.artwork.id, pinnedArt.id);
});

test('shuffleTodayArtwork advances through pool and fetches next museum page when pool is exhausted', async () => {
  const highlights = getCuratedHighlights();
  const singlePool = [highlights[0]];
  const pageTwoPool = [highlights[4], highlights[5]];

  const catalog = createFakeCatalog({
    highlights: [highlights[0]],
    fetchArtworks: async (params) => (params.page === 1 ? singlePool : pageTwoPool),
  });

  const engine = createRotationEngine({
    catalog,
    kv: createMemoryKv(),
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await engine.bootstrap();
  assert.equal(engine.getSnapshot().todayArtwork.id, highlights[0].id);

  await engine.shuffleTodayArtwork();

  const snap = engine.getSnapshot();
  assert.equal(snap.refreshingDaily, false);
  assert.ok(pageTwoPool.some((a) => a.id === snap.todayArtwork.id));
  assert.ok(catalog.calls.some((c) => (c.page ?? 1) >= 2));
});
