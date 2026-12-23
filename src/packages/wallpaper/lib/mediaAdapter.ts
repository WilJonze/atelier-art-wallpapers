import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { Linking, Platform } from 'react-native';
import type { DeviceMediaBridge } from '../controller';

export const deviceMediaAdapter: DeviceMediaBridge = {
  isWeb(): boolean {
    return Platform.OS === 'web';
  },

  async openUrl(url: string): Promise<void> {
    await Linking.openURL(url);
  },

  async requestGalleryPermission(): Promise<boolean> {
    const permission = await MediaLibrary.requestPermissionsAsync();
    return permission.granted;
  },

  async downloadToCache(url: string, filename: string): Promise<string> {
    const destination = new File(Paths.cache, filename);
    const downloaded = await File.downloadFileAsync(url, destination, {
      idempotent: true,
    });
    return downloaded.uri;
  },

  async saveFileToGallery(fileUri: string): Promise<void> {
    await MediaLibrary.saveToLibraryAsync(fileUri);
  },
};
