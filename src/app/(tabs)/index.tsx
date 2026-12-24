import { useRouter } from 'expo-router';
import React from 'react';
import { TodayScreen } from '../../screens/TodayScreen';

export default function TodayRoute() {
  const router = useRouter();

  return (
    <TodayScreen
      onOpenStudio={(artwork) =>
        router.push({ pathname: '/studio/[id]', params: { id: artwork.id } })
      }
      onOpenScheduleTab={() => router.navigate('/schedule')}
    />
  );
}
