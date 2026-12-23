import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { Linking, Platform } from 'react-native';
import type { Artwork } from '../../catalog';
import type { MediaSavePort } from '../controller';

export const deviceMediaAdapter: MediaSavePort = {
  async saveArtwork(artwork: Artwork): Promise<{ ok: boolean; message: string }> {
    if (Platform.OS === 'web') {
      await Linking.openURL(artwork.imageUrl);
      return {
        ok: true,
        message: 'Opened full-resolution artwork in a new tab so you can save it.',
      };
    }

    const permission = await MediaLibrary.requestPermissionsAsync();
    if (!permission.granted) {
      return {
        ok: false,
        message: 'Gallery permission is required to save high-resolution artworks.',
      };
    }

    const safeSlug = artwork.id.replace(/[^a-zA-Z0-9_-]/g, '_');
    const destination = new File(Paths.cache, `atelier_${safeSlug}.jpg`);
    const downloaded = await File.downloadFileAsync(artwork.imageUrl, destination, {
      idempotent: true,
    });

    await MediaLibrary.saveToLibraryAsync(downloaded.uri);
    return {
      ok: true,
      message: `Saved "${artwork.title}" in high resolution to your Photos.`,
    };
  },
};
