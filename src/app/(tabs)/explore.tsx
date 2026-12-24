import { useRouter } from 'expo-router';
import React from 'react';
import { ExploreScreen } from '../../screens/ExploreScreen';

export default function ExploreRoute() {
  const router = useRouter();

  return (
    <ExploreScreen
      onSelectArtwork={(artwork) =>
        router.push({ pathname: '/studio/[id]', params: { id: artwork.id } })
      }
    />
  );
}
