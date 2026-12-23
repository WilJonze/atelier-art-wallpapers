import AsyncStorage from '@react-native-async-storage/async-storage';
import type { KeyValueStore } from './persistence';

export const asyncStorageAdapter: KeyValueStore = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
};
