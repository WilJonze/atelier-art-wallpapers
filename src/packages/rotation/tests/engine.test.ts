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

test('applyWallpaper deduplicates Wallpaper History by Artwork, enforces 60-entry cap, and persists', async () => {
  const highlights = getCuratedHighlights();
  const existingHistory = Array.from({ length: 60 }, (_, i) => ({
    artwork: { ...highlights[0], id: `hist-${i}`, title: `History ${i}` },
    appliedAt: `2026-11-${String((i % 28) + 1).padStart(2, '0')}T07:00:00.000Z`,
    target: 'both' as const,
    framing: 'cover' as const,
    source: 'manual' as const,
  }));

  const kv = createMemoryKv({
    'atelier:history:v1': JSON.stringify(existingHistory),
  });
  const wallpaper = createFakeWallpaper({ nativeSupported: true });
  const engine = createRotationEngine({
    catalog: createFakeCatalog(),
    kv,
    wallpaper,
    now: () => new Date(2026, 11, 23, 9, 0, 0),
  });

  await engine.bootstrap();

  // Apply a brand new artwork -> capped at 60, newest first
  const feedback = await engine.applyWallpaper(highlights[2], {
    target: 'lock',
    framing: 'matte',
    showCaption: true,
  });

  assert.equal(feedback.ok, true);
  assert.equal(feedback.simulated, false);
  assert.equal(engine.getSnapshot().applying, false);
  assert.equal(engine.getSnapshot().history.length, 60);
  assert.equal(engine.getSnapshot().history[0].artwork.id, highlights[2].id);
  assert.equal(engine.getSnapshot().history[0].target, 'lock');
  assert.equal(engine.getSnapshot().history[0].framing, 'matte');
  assert.equal(wallpaper.appliedCalls[0].showCaption, true);

  // Re-applying an existing history Artwork moves it to index 0 without duplicating
  const repeatArt = existingHistory[5].artwork;
  await engine.applyWallpaper(repeatArt);
  const history = engine.getSnapshot().history;
  assert.equal(history.length, 60);
  assert.equal(history[0].artwork.id, repeatArt.id);
  assert.equal(
    history.filter((entry) => entry.artwork.id === repeatArt.id).length,
    1
  );

  const persistedHistory = JSON.parse(kv.dump()['atelier:history:v1']);
  assert.equal(persistedHistory.length, 60);
  assert.equal(persistedHistory[0].artwork.id, repeatArt.id);
});

test('updateSchedule persists config, refreshes pool when collection changes, syncs Rotation Queue, and reschedules', async () => {
  const highlights = getCuratedHighlights();
  const ukiyoePool = [highlights[2], highlights[3]];

  const catalog = createFakeCatalog({
    fetchArtworks: async (params) =>
      params.collection === 'ukiyoe' ? ukiyoePool : [highlights[0], highlights[1]],
  });
  const kv = createMemoryKv();
  const wallpaper = createFakeWallpaper({ nativeSupported: true });

  const engine = createRotationEngine({
    catalog,
    kv,
    wallpaper,
    now: () => new Date(2026, 11, 23, 9, 0, 0),
  });

  await engine.bootstrap();
  wallpaper.syncedQueues.length = 0;
  wallpaper.scheduledConfigs.length = 0;

  await engine.updateSchedule({ collection: 'ukiyoe', hour: 6, minute: 30 });

  const snap = engine.getSnapshot();
  assert.equal(snap.schedule.collection, 'ukiyoe');
  assert.equal(snap.schedule.hour, 6);
  assert.equal(snap.schedule.minute, 30);
  assert.deepEqual(
    snap.dailyPool.map((a) => a.id),
    ukiyoePool.map((a) => a.id)
  );
  assert.deepEqual(
    wallpaper.syncedQueues[0].map((a) => a.id),
    ukiyoePool.map((a) => a.id)
  );
  assert.equal(wallpaper.scheduledConfigs[0].collection, 'ukiyoe');

  const persisted = JSON.parse(kv.dump()['atelier:schedule:v1']);
  assert.equal(persisted.collection, 'ukiyoe');
  assert.equal(persisted.hour, 6);
});

test('runDailyRotationNow applies native rotation on Android and advances unseen Artwork in Preview Mode', async () => {
  const highlights = getCuratedHighlights();

  // 1) Native Android path
  const nativeWallpaper = createFakeWallpaper({
    nativeSupported: true,
    nativeRotationResult: {
      artworkId: highlights[1].id,
      title: highlights[1].title,
      artist: highlights[1].artist,
      appliedAt: '2026-12-23T10:00:00.000Z',
    },
  });
  const nativeEngine = createRotationEngine({
    catalog: createFakeCatalog({ fetchArtworks: async () => highlights.slice(0, 4) }),
    kv: createMemoryKv(),
    wallpaper: nativeWallpaper,
    now: () => new Date(2026, 11, 23, 10, 0, 0),
  });

  await nativeEngine.bootstrap();
  const nativeFeedback = await nativeEngine.runDailyRotationNow();
  assert.equal(nativeFeedback.ok, true);
  assert.equal(nativeFeedback.simulated, false);
  assert.equal(nativeEngine.getSnapshot().todayArtwork.id, highlights[1].id);
  assert.equal(nativeEngine.getSnapshot().history[0].source, 'daily_auto');

  // 2) Preview Mode path skips artworks already in Wallpaper History
  const previewPool = [highlights[0], highlights[1], highlights[2]];
  const previewKv = createMemoryKv({
    'atelier:today:v1': JSON.stringify({
      dateKey: '2026-12-23',
      artwork: highlights[0],
    }),
    'atelier:history:v1': JSON.stringify([
      {
        artwork: highlights[1],
        appliedAt: '2026-12-22T07:00:00.000Z',
        target: 'both',
        framing: 'cover',
        source: 'daily_auto',
      },
    ]),
  });
  const previewEngine = createRotationEngine({
    catalog: createFakeCatalog({ fetchArtworks: async () => previewPool }),
    kv: previewKv,
    wallpaper: createFakeWallpaper({ nativeSupported: false }),
    now: () => new Date(2026, 11, 23, 10, 0, 0),
  });

  await previewEngine.bootstrap();
  const previewFeedback = await previewEngine.runDailyRotationNow();

  assert.equal(previewFeedback.ok, true);
  assert.equal(previewFeedback.simulated, true);
  assert.equal(previewEngine.getSnapshot().todayArtwork.id, highlights[2].id);
  assert.equal(previewEngine.getSnapshot().history[0].artwork.id, highlights[2].id);
  assert.equal(previewEngine.getSnapshot().history[0].source, 'daily_auto');
});

test('updateSchedule racing slow bootstrap hydration is never clobbered by stale museum pool or status', async () => {
  const highlights = getCuratedHighlights();
  const staleMasterpieces = [highlights[0], highlights[1]];
  const ukiyoePool = [highlights[2], highlights[3]];

  let resolveInitialFetch!: (artworks: Artwork[]) => void;
  const catalog = createFakeCatalog({
    fetchArtworks: (params) => {
      if (params.collection === 'ukiyoe') {
        return Promise.resolve(ukiyoePool);
      }
      return new Promise<Artwork[]>((resolve) => {
        resolveInitialFetch = resolve;
      });
    },
  });

  const kv = createMemoryKv();
  const wallpaper = createFakeWallpaper({ nativeSupported: true });
  const engine = createRotationEngine({
    catalog,
    kv,
    wallpaper,
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  const boot = engine.bootstrap();
  await new Promise((r) => setTimeout(r, 15));

  // User switches collection while initial bootstrap fetch is still pending
  await engine.updateSchedule({ collection: 'ukiyoe', framing: 'matte' });

  // Stale masterpieces hydration finally returns
  resolveInitialFetch(staleMasterpieces);
  await boot;

  const snap = engine.getSnapshot();
  assert.equal(snap.schedule.collection, 'ukiyoe');
  assert.equal(snap.schedule.framing, 'matte');
  assert.deepEqual(
    snap.dailyPool.map((a) => a.id),
    ukiyoePool.map((a) => a.id)
  );
  // Last synced queue must still be ukiyoe, not stale masterpieces
  assert.deepEqual(
    wallpaper.syncedQueues[wallpaper.syncedQueues.length - 1].map((a) => a.id),
    ukiyoePool.map((a) => a.id)
  );
});

test('overlapping updateSchedule calls preserve the latest user choice across KV and native sync', async () => {
  const highlights = getCuratedHighlights();
  const ukiyoePool = [highlights[2]];
  const modernPool = [highlights[4]];

  let resolveUkiyoe!: (artworks: Artwork[]) => void;
  const catalog = createFakeCatalog({
    fetchArtworks: (params) => {
      if (params.collection === 'ukiyoe') {
        return new Promise<Artwork[]>((resolve) => {
          resolveUkiyoe = resolve;
        });
      }
      if (params.collection === 'modern') {
        return Promise.resolve(modernPool);
      }
      return Promise.resolve([highlights[0]]);
    },
  });

  const kv = createMemoryKv();
  const wallpaper = createFakeWallpaper({ nativeSupported: true });
  const engine = createRotationEngine({
    catalog,
    kv,
    wallpaper,
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await engine.bootstrap();
  const first = engine.updateSchedule({ collection: 'ukiyoe' });
  const second = engine.updateSchedule({ collection: 'modern' });
  await new Promise((r) => setTimeout(r, 10));
  resolveUkiyoe?.(ukiyoePool);
  await Promise.all([first, second]);

  assert.equal(engine.getSnapshot().schedule.collection, 'modern');
  assert.deepEqual(
    engine.getSnapshot().dailyPool.map((a) => a.id),
    modernPool.map((a) => a.id)
  );
  const persisted = JSON.parse(kv.dump()['atelier:schedule:v1']);
  assert.equal(persisted.collection, 'modern');
});

test('same-day Today Masterpiece survives bootstrap and offline launch persists Today Masterpiece for the day', async () => {
  const highlights = getCuratedHighlights();
  const pinnedToday = highlights[3];

  // Same-day persisted artwork is preserved despite fresh fetch
  const sameDayKv = createMemoryKv({
    'atelier:today:v1': JSON.stringify({
      dateKey: '2026-12-23',
      artwork: pinnedToday,
    }),
  });
  const sameDayEngine = createRotationEngine({
    catalog: createFakeCatalog({ fetchArtworks: async () => [highlights[0], highlights[1]] }),
    kv: sameDayKv,
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 14, 0, 0),
  });
  await sameDayEngine.bootstrap();
  assert.equal(sameDayEngine.getSnapshot().todayArtwork.id, pinnedToday.id);

  // Offline launch persists initial Today's Masterpiece to KV
  const offlineKv = createMemoryKv();
  const offlineEngine = createRotationEngine({
    catalog: createFakeCatalog({
      fetchArtworks: async () => {
        throw new Error('Offline');
      },
    }),
    kv: offlineKv,
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });
  await offlineEngine.bootstrap();
  const persisted = JSON.parse(offlineKv.dump()['atelier:today:v1']);
  assert.equal(persisted.dateKey, '2026-12-23');
  assert.equal(persisted.artwork.id, offlineEngine.getSnapshot().todayArtwork.id);
});

test('bootstrap is single-flight idempotent under React Strict Mode double invocation', async () => {
  const catalog = createFakeCatalog();
  const engine = createRotationEngine({
    catalog,
    kv: createMemoryKv(),
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await Promise.all([engine.bootstrap(), engine.bootstrap()]);
  assert.equal(catalog.calls.length, 1);
});

test('removing the last Favorite after browsing ukiyoe refreshes masterpieces pool before syncing queue', async () => {
  const highlights = getCuratedHighlights();
  const fav = highlights[5];
  const ukiyoePool = [highlights[2]];
  const masterpiecesPool = [highlights[0], highlights[1]];

  const catalog = createFakeCatalog({
    fetchArtworks: async (params) =>
      params.collection === 'ukiyoe' ? ukiyoePool : masterpiecesPool,
  });
  const wallpaper = createFakeWallpaper({ nativeSupported: true });
  const engine = createRotationEngine({
    catalog,
    kv: createMemoryKv({ 'atelier:favorites:v1': JSON.stringify([fav]) }),
    wallpaper,
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await engine.bootstrap();
  await engine.updateSchedule({ collection: 'ukiyoe' });
  await engine.updateSchedule({ collection: 'favorites' });
  wallpaper.syncedQueues.length = 0;

  await engine.toggleFavorite(fav);

  assert.equal(engine.getSnapshot().schedule.collection, 'masterpieces');
  assert.deepEqual(
    engine.getSnapshot().dailyPool.map((a) => a.id),
    masterpiecesPool.map((a) => a.id)
  );
  assert.deepEqual(
    wallpaper.syncedQueues[wallpaper.syncedQueues.length - 1].map((a) => a.id),
    masterpiecesPool.map((a) => a.id)
  );
});

test('background Android reconciliation ignores older native runs once a newer manual wallpaper is applied', async () => {
  const highlights = getCuratedHighlights();
  const olderNativeArt = highlights[4];
  const newerManualArt = highlights[1];

  const kv = createMemoryKv({
    'atelier:history:v1': JSON.stringify([
      {
        artwork: newerManualArt,
        appliedAt: '2026-12-23T09:00:00.000Z',
        target: 'both',
        framing: 'cover',
        source: 'manual',
      },
    ]),
    'atelier:today:v1': JSON.stringify({
      dateKey: '2026-12-23',
      artwork: newerManualArt,
    }),
  });

  const engine = createRotationEngine({
    catalog: createFakeCatalog({ fetchArtworks: async () => [olderNativeArt, newerManualArt] }),
    kv,
    wallpaper: createFakeWallpaper({
      nativeSupported: true,
      initialStatus: {
        lastArtworkId: olderNativeArt.id,
        lastArtworkTitle: olderNativeArt.title,
        lastRunAt: '2026-12-23T07:00:00.000Z',
      },
    }),
    now: () => new Date(2026, 11, 23, 10, 0, 0),
  });

  await engine.bootstrap();

  assert.equal(engine.getSnapshot().todayArtwork.id, newerManualArt.id);
  assert.equal(engine.getSnapshot().history[0].artwork.id, newerManualArt.id);
  assert.equal(engine.getSnapshot().history.length, 1);
});

test('setTodayArtwork wins over a slow page-2 shuffleTodayArtwork fetch', async () => {
  const highlights = getCuratedHighlights();
  const pinnedArt = highlights[6];
  let resolvePageTwo!: (artworks: Artwork[]) => void;

  const catalog = createFakeCatalog({
    highlights: [highlights[0]],
    fetchArtworks: (params) => {
      if (params.page === 1) return Promise.resolve([highlights[0]]);
      return new Promise<Artwork[]>((resolve) => {
        resolvePageTwo = resolve;
      });
    },
  });

  const engine = createRotationEngine({
    catalog,
    kv: createMemoryKv(),
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await engine.bootstrap();
  const shufflePromise = engine.shuffleTodayArtwork();
  await new Promise((r) => setTimeout(r, 10));

  await engine.setTodayArtwork(pinnedArt);
  resolvePageTwo([highlights[2], highlights[3]]);
  await shufflePromise;

  assert.equal(engine.getSnapshot().todayArtwork.id, pinnedArt.id);
});

test('findArtworkById resolves Today Masterpiece, hydrated Favorites, Wallpaper History, Rotation Queue, and catalog Artworks', async () => {
  const highlights = getCuratedHighlights();
  const persistedTodayArt: Artwork = {
    ...highlights[0],
    id: 'aic-today-700',
    title: 'Persisted Today Masterpiece',
  };
  const persistedFavorite: Artwork = {
    ...highlights[1],
    id: 'cma-fav-701',
    title: 'Persisted Favorite Canvas',
  };
  const persistedHistoryArt: Artwork = {
    ...highlights[2],
    id: 'met-hist-802',
    title: 'Persisted History Masterwork',
  };
  const queueArt: Artwork = {
    ...highlights[3],
    id: 'aic-queue-903',
    title: 'Queued Museum Painting',
  };
  const exploreArt: Artwork = {
    ...highlights[4],
    id: 'aic-explore-904',
    title: 'Browsed Explore Painting',
  };

  const kv = createMemoryKv({
    'atelier:today:v1': JSON.stringify({
      dateKey: '2026-12-23',
      artwork: persistedTodayArt,
    }),
    'atelier:favorites:v1': JSON.stringify([persistedFavorite]),
    'atelier:history:v1': JSON.stringify([
      {
        artwork: persistedHistoryArt,
        appliedAt: '2026-12-23T09:00:00.000Z',
        target: 'both',
        framing: 'matte',
        source: 'manual',
      },
    ]),
  });

  // rememberFetched: false simulates catalog LRU eviction so queueArt is resolved strictly
  // via snapshot.dailyPool rather than falling through to catalog.getArtworkById.
  const engine = createRotationEngine({
    catalog: createFakeCatalog({
      highlights: [highlights[0]],
      fetchArtworks: async () => [queueArt],
      lookupArtworks: [exploreArt],
      rememberFetched: false,
    }),
    kv,
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 10, 0, 0),
  });

  // Before bootstrap, initial Curated Highlight and catalog lookups resolve immediately,
  // while persisted Today's Masterpiece, Favorites, and History wait for hydration.
  assert.equal(engine.findArtworkById(highlights[0].id)?.id, highlights[0].id);
  assert.equal(engine.findArtworkById(exploreArt.id)?.title, 'Browsed Explore Painting');
  assert.equal(engine.findArtworkById(persistedTodayArt.id), undefined);
  assert.equal(engine.findArtworkById(persistedFavorite.id), undefined);
  assert.equal(engine.findArtworkById(''), undefined);
  assert.equal(engine.findArtworkById('   '), undefined);

  await engine.bootstrap();

  assert.equal(
    engine.findArtworkById(`  ${persistedTodayArt.id}  `)?.title,
    'Persisted Today Masterpiece'
  );
  assert.equal(engine.findArtworkById(persistedFavorite.id)?.title, 'Persisted Favorite Canvas');
  assert.equal(engine.findArtworkById(persistedHistoryArt.id)?.title, 'Persisted History Masterwork');
  assert.equal(engine.findArtworkById(queueArt.id)?.title, 'Queued Museum Painting');
  assert.equal(engine.findArtworkById(exploreArt.id)?.title, 'Browsed Explore Painting');
  assert.equal(engine.findArtworkById('unknown-artwork-id'), undefined);
});

test('bootstrap normalizes invalid persisted Framing Style and Display Target values to defaults', async () => {
  const highlights = getCuratedHighlights();
  const kv = createMemoryKv({
    'atelier:schedule:v1': JSON.stringify({
      enabled: true,
      hour: 9,
      minute: 30,
      target: 'desktop',
      framing: 'stretch',
      collection: 'ukiyoe',
    }),
  });

  const engine = createRotationEngine({
    catalog: createFakeCatalog({
      highlights: [highlights[0]],
      fetchArtworks: async () => [highlights[0]],
    }),
    kv,
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 23, 8, 0, 0),
  });

  await engine.bootstrap();

  assert.equal(engine.getSnapshot().schedule.target, 'both');
  assert.equal(engine.getSnapshot().schedule.framing, 'cover');
  assert.equal(engine.getSnapshot().schedule.hour, 9);
  assert.equal(engine.getSnapshot().schedule.minute, 30);
  assert.equal(engine.getSnapshot().schedule.collection, 'ukiyoe');
});

test('cold launch deterministically initializes Today Masterpiece for the current calendar day before hydration', () => {
  const highlights = getCuratedHighlights();
  const fixtureHighlights = [highlights[0], highlights[1], highlights[2]];

  const dec24Engine = createRotationEngine({
    catalog: createFakeCatalog({ highlights: fixtureHighlights }),
    kv: createMemoryKv(),
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 24, 8, 0, 0),
  });
  const dec25Engine = createRotationEngine({
    catalog: createFakeCatalog({ highlights: fixtureHighlights }),
    kv: createMemoryKv(),
    wallpaper: createFakeWallpaper(),
    now: () => new Date(2026, 11, 25, 8, 0, 0),
  });

  // 2026-12-24 -> index 1 ('aic-27992'), 2026-12-25 -> index 2 ('aic-24645')
  assert.equal(dec24Engine.getSnapshot().todayArtwork.id, 'aic-27992');
  assert.equal(dec25Engine.getSnapshot().todayArtwork.id, 'aic-24645');
});
