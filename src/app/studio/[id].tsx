import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { WallpaperStudioScreen } from '../../screens/WallpaperStudioScreen';

export default function WallpaperStudioRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const artworkId = Array.isArray(id) ? (id[0] ?? '') : (id ?? '');

  return (
    <WallpaperStudioScreen
      artworkId={artworkId}
      onClose={() => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace('/');
        }
      }}
      onReturnHome={() => {
        if (router.canGoBack()) {
          router.dismissTo('/');
        } else {
          router.replace('/');
        }
      }}
    />
  );
}
