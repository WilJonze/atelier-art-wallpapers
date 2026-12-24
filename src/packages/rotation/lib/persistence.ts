import type { Artwork } from '../../catalog';
import { isFramingMode, isWallpaperTarget } from '../../wallpaper/specs';
import {
  DEFAULT_SCHEDULE_CONFIG,
  type AppliedWallpaperRecord,
  type DailyScheduleConfig,
} from './types';

export const STORAGE_KEYS = {
  FAVORITES: 'atelier:favorites:v1',
  HISTORY: 'atelier:history:v1',
  SCHEDULE: 'atelier:schedule:v1',
  TODAY_ARTWORK: 'atelier:today:v1',
} as const;

export const MAX_HISTORY_ENTRIES = 60;

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

interface StoredTodayArtwork {
  dateKey: string;
  artwork: Artwork;
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface RotationPersistence {
  loadFavorites(): Promise<Artwork[]>;
  saveFavorites(favorites: Artwork[]): Promise<void>;
  loadHistory(): Promise<AppliedWallpaperRecord[]>;
  saveHistory(history: AppliedWallpaperRecord[]): Promise<void>;
  loadScheduleConfig(): Promise<DailyScheduleConfig>;
  saveScheduleConfig(config: DailyScheduleConfig): Promise<void>;
  loadTodayArtwork(now: Date): Promise<Artwork | null>;
  saveTodayArtwork(artwork: Artwork, now: Date): Promise<void>;
}

export function createPersistence(kv: KeyValueStore): RotationPersistence {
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
        const parsed = JSON.parse(raw) as Partial<DailyScheduleConfig>;
        return {
          ...DEFAULT_SCHEDULE_CONFIG,
          ...parsed,
          target: isWallpaperTarget(parsed.target)
            ? parsed.target
            : DEFAULT_SCHEDULE_CONFIG.target,
          framing: isFramingMode(parsed.framing)
            ? parsed.framing
            : DEFAULT_SCHEDULE_CONFIG.framing,
        };
      } catch {
        return { ...DEFAULT_SCHEDULE_CONFIG };
      }
    },

    async saveScheduleConfig(config: DailyScheduleConfig): Promise<void> {
      await kv.setItem(STORAGE_KEYS.SCHEDULE, JSON.stringify(config));
    },

    async loadTodayArtwork(now: Date): Promise<Artwork | null> {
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

    async saveTodayArtwork(artwork: Artwork, now: Date): Promise<void> {
      const payload: StoredTodayArtwork = {
        dateKey: getLocalDateKey(now),
        artwork,
      };
      await kv.setItem(STORAGE_KEYS.TODAY_ARTWORK, JSON.stringify(payload));
    },
  };
}
