import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtworkDetailModal } from './src/components/ArtworkDetailModal';
import { AtelierProvider } from './src/context/AtelierContext';
import type { Artwork } from './src/packages/catalog';
import { CollectionScreen } from './src/screens/CollectionScreen';
import { ExploreScreen } from './src/screens/ExploreScreen';
import { ScheduleScreen } from './src/screens/ScheduleScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { colors } from './src/theme/tokens';

type TabKey = 'today' | 'explore' | 'collection' | 'schedule';

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'today', label: 'Today', icon: 'sparkles-outline', activeIcon: 'sparkles' },
  { key: 'explore', label: 'Explore', icon: 'compass-outline', activeIcon: 'compass' },
  { key: 'collection', label: 'Saved', icon: 'heart-outline', activeIcon: 'heart' },
  { key: 'schedule', label: 'Daily', icon: 'calendar-outline', activeIcon: 'calendar' },
];

function AtelierShell() {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [selectedArtwork, setSelectedArtwork] = useState<Artwork | null>(null);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      <View style={styles.stage}>
        {activeTab === 'today' && (
          <TodayScreen
            onOpenStudio={(art) => setSelectedArtwork(art)}
            onOpenScheduleTab={() => setActiveTab('schedule')}
          />
        )}
        {activeTab === 'explore' && (
          <ExploreScreen onSelectArtwork={(art) => setSelectedArtwork(art)} />
        )}
        {activeTab === 'collection' && (
          <CollectionScreen onSelectArtwork={(art) => setSelectedArtwork(art)} />
        )}
        {activeTab === 'schedule' && <ScheduleScreen />}
      </View>

      <View
        style={[
          styles.tabBar,
          { paddingBottom: Math.max(insets.bottom, 10) },
        ]}
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={styles.tabItem}
            >
              <Ionicons
                name={active ? tab.activeIcon : tab.icon}
                size={21}
                color={active ? colors.accent : colors.textMuted}
              />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ArtworkDetailModal
        artwork={selectedArtwork}
        visible={selectedArtwork !== null}
        onClose={() => setSelectedArtwork(null)}
      />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AtelierProvider>
        <AtelierShell />
      </AtelierProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  stage: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#101014',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
    paddingHorizontal: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  tabLabelActive: {
    color: colors.accent,
  },
});
