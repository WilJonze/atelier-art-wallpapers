import AsyncStorage from '@react-native-async-storage/async-storage';

export interface AsyncKvAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export const asyncStorageAdapter: AsyncKvAdapter = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
};
