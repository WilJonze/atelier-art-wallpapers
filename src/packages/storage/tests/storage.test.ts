import assert from 'node:assert/strict';
import test from 'node:test';
import { getCuratedHighlights } from '../../catalog';
import { DEFAULT_SCHEDULE_CONFIG, type AppliedWallpaperRecord } from '../../rotation/schedule';
import { createAtelierStorage, type KeyValueStore } from '../controller';

function createMemoryKv(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
  };
}

test('storage persists favorites and merges partial schedule configs with defaults', async () => {
  const kv = createMemoryKv();
  const storage = createAtelierStorage(kv);
  const [art] = getCuratedHighlights();

  assert.deepEqual(await storage.loadFavorites(), []);
  await storage.saveFavorites([art]);
  assert.equal((await storage.loadFavorites())[0].id, art.id);

  await storage.saveScheduleConfig({ ...DEFAULT_SCHEDULE_CONFIG, hour: 9, wifiOnly: true });
  const loaded = await storage.loadScheduleConfig();
  assert.equal(loaded.hour, 9);
  assert.equal(loaded.wifiOnly, true);
  assert.equal(loaded.framing, DEFAULT_SCHEDULE_CONFIG.framing);
});

test('storage expires Today Masterpiece automatically on the next calendar day', async () => {
  const storage = createAtelierStorage(createMemoryKv());
  const [art] = getCuratedHighlights();

  const dayOne = new Date(2026, 11, 22, 9, 0, 0);
  const dayTwo = new Date(2026, 11, 23, 9, 0, 0);

  await storage.saveTodayArtwork(art, dayOne);
  assert.equal((await storage.loadTodayArtwork(dayOne))?.id, art.id);
  assert.equal(await storage.loadTodayArtwork(dayTwo), null);
});

test('storage caps Wallpaper History at 60 entries', async () => {
  const storage = createAtelierStorage(createMemoryKv());
  const [art] = getCuratedHighlights();

  const records: AppliedWallpaperRecord[] = Array.from({ length: 75 }, (_, i) => ({
    artwork: { ...art, id: `art-${i}` },
    appliedAt: new Date(2026, 11, 22, 0, i).toISOString(),
    target: 'both',
    framing: 'cover',
    source: 'manual',
  }));

  await storage.saveHistory(records);
  const loaded = await storage.loadHistory();
  assert.equal(loaded.length, 60);
  assert.equal(loaded[0].artwork.id, 'art-0');
});
