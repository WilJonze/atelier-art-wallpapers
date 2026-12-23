import { createAtelierStorage, getLocalDateKey } from './controller';
import { asyncStorageAdapter } from './lib/asyncStorageAdapter';

export { createAtelierStorage, getLocalDateKey };
export type { AtelierStorage, KeyValueStore } from './controller';

const defaultStorage = createAtelierStorage(asyncStorageAdapter);

export const loadFavorites = defaultStorage.loadFavorites;
export const saveFavorites = defaultStorage.saveFavorites;
export const loadHistory = defaultStorage.loadHistory;
export const saveHistory = defaultStorage.saveHistory;
export const loadScheduleConfig = defaultStorage.loadScheduleConfig;
export const saveScheduleConfig = defaultStorage.saveScheduleConfig;
export const loadTodayArtwork = defaultStorage.loadTodayArtwork;
export const saveTodayArtwork = defaultStorage.saveTodayArtwork;
