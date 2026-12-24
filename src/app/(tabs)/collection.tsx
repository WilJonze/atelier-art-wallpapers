import { useRouter } from 'expo-router';
import React from 'react';
import { CollectionScreen } from '../../screens/CollectionScreen';

export default function CollectionRoute() {
  const router = useRouter();

  return (
    <CollectionScreen
      onSelectArtwork={(artwork) =>
        router.push({ pathname: '/studio/[id]', params: { id: artwork.id } })
      }
    />
  );
}
