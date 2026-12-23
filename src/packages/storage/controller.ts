import type { Artwork } from '../catalog';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type AppliedWallpaperRecord,
  type DailyScheduleConfig,
} from '../rotation/schedule';
import { getLocalDateKey, MAX_HISTORY_ENTRIES, STORAGE_KEYS } from './lib/keys';

export { getLocalDateKey };

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

interface StoredTodayArtwork {
  dateKey: string;
  artwork: Artwork;
}

export interface AtelierStorage {
  loadFavorites(): Promise<Artwork[]>;
  saveFavorites(favorites: Artwork[]): Promise<void>;
  loadHistory(): Promise<AppliedWallpaperRecord[]>;
  saveHistory(history: AppliedWallpaperRecord[]): Promise<void>;
  loadScheduleConfig(): Promise<DailyScheduleConfig>;
  saveScheduleConfig(config: DailyScheduleConfig): Promise<void>;
  loadTodayArtwork(now?: Date): Promise<Artwork | null>;
  saveTodayArtwork(artwork: Artwork, now?: Date): Promise<void>;
}

export function createAtelierStorage(kv: KeyValueStore): AtelierStorage {
  return {
    async loadFavorites(): Promise<Artwork[]> {
      try {
        const raw = await kv.getItem(STORAGE_KEYS.FAVORITES);
        return raw ? (JSON.parse(raw) as Artwork[]) : [];
      } catch {
        return [];
      }
    },

    async saveFavorites(favorites: Artwork[]): Promise<void> {
      await kv.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(favorites));
    },

    async loadHistory(): Promise<AppliedWallpaperRecord[]> {
      try {
        const raw = await kv.getItem(STORAGE_KEYS.HISTORY);
        return raw ? (JSON.parse(raw) as AppliedWallpaperRecord[]) : [];
      } catch {
        return [];
      }
    },

    async saveHistory(history: AppliedWallpaperRecord[]): Promise<void> {
      await kv.setItem(
        STORAGE_KEYS.HISTORY,
        JSON.stringify(history.slice(0, MAX_HISTORY_ENTRIES))
      );
    },

    async loadScheduleConfig(): Promise<DailyScheduleConfig> {
      try {
        const raw = await kv.getItem(STORAGE_KEYS.SCHEDULE);
        if (!raw) return { ...DEFAULT_SCHEDULE_CONFIG };
        return {
          ...DEFAULT_SCHEDULE_CONFIG,
          ...(JSON.parse(raw) as Partial<DailyScheduleConfig>),
        };
      } catch {
        return { ...DEFAULT_SCHEDULE_CONFIG };
      }
    },

    async saveScheduleConfig(config: DailyScheduleConfig): Promise<void> {
      await kv.setItem(STORAGE_KEYS.SCHEDULE, JSON.stringify(config));
    },

    async loadTodayArtwork(now: Date = new Date()): Promise<Artwork | null> {
      try {
        const raw = await kv.getItem(STORAGE_KEYS.TODAY_ARTWORK);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as StoredTodayArtwork;
        if (parsed.dateKey !== getLocalDateKey(now)) return null;
        return parsed.artwork;
      } catch {
        return null;
      }
    },

    async saveTodayArtwork(artwork: Artwork, now: Date = new Date()): Promise<void> {
      const payload: StoredTodayArtwork = {
        dateKey: getLocalDateKey(now),
        artwork,
      };
      await kv.setItem(STORAGE_KEYS.TODAY_ARTWORK, JSON.stringify(payload));
    },
  };
}
