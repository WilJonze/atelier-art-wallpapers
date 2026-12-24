import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtworkCard } from '../components/ArtworkCard';
import { useAtelier } from '../context/AtelierContext';
import type { Artwork } from '../packages/catalog';
import type { AppliedWallpaperRecord } from '../packages/rotation/schedule';
import { getFramingStyleSpec } from '../packages/wallpaper/specs';
import { colors, radii, spacing } from '../theme/tokens';

interface CollectionScreenProps {
  onSelectArtwork: (artwork: Artwork) => void;
}

type Segment = 'favorites' | 'history';

function formatAppliedDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function CollectionScreen({ onSelectArtwork }: CollectionScreenProps) {
  const insets = useSafeAreaInsets();
  const {
    favorites,
    history,
    isFavorite,
    toggleFavorite,
    schedule,
    updateSchedule,
  } = useAtelier();

  const [segment, setSegment] = useState<Segment>('favorites');
  const usingFavoritesForDaily = schedule.collection === 'favorites';

  const renderHistoryRow = ({ item }: { item: AppliedWallpaperRecord }) => (
    <Pressable
      onPress={() => onSelectArtwork(item.artwork)}
      style={({ pressed }) => [styles.historyRow, pressed && { opacity: 0.85 }]}
    >
      <Image
        source={{ uri: item.artwork.thumbnailUrl }}
        style={styles.historyThumb}
        contentFit="cover"
        transition={200}
      />
      <View style={styles.historyMeta}>
        <Text style={styles.historyTitle} numberOfLines={1}>
          {item.artwork.title}
        </Text>
        <Text style={styles.historyArtist} numberOfLines={1}>
          {item.artwork.artist}
        </Text>
        <View style={styles.historyTags}>
          <View style={styles.miniTag}>
            <Text style={styles.miniTagText}>
              {item.source === 'daily_auto' ? 'Auto Daily' : 'Manual'}
            </Text>
          </View>
          <View style={styles.miniTag}>
            <Text style={styles.miniTagText}>
              {getFramingStyleSpec(item.framing).shortLabel}
            </Text>
          </View>
          <Text style={styles.historyTime}>{formatAppliedDate(item.appliedAt)}</Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Text style={styles.screenTitle}>Your Collection</Text>
        <Text style={styles.screenSubtitle}>
          Curated favorites &amp; recently displayed wallpapers
        </Text>

        <View style={styles.segmented}>
          <Pressable
            onPress={() => setSegment('favorites')}
            style={[styles.segBtn, segment === 'favorites' && styles.segBtnActive]}
          >
            <Text
              style={[styles.segText, segment === 'favorites' && styles.segTextActive]}
            >
              Favorites ({favorites.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setSegment('history')}
            style={[styles.segBtn, segment === 'history' && styles.segBtnActive]}
          >
            <Text
              style={[styles.segText, segment === 'history' && styles.segTextActive]}
            >
              History ({history.length})
            </Text>
          </Pressable>
        </View>
      </View>

      {segment === 'favorites' ? (
        <>
          {favorites.length > 0 && (
            <Pressable
              onPress={() =>
                updateSchedule({
                  collection: usingFavoritesForDaily ? 'masterpieces' : 'favorites',
                })
              }
              style={styles.dailySourceBanner}
            >
              <Ionicons
                name={usingFavoritesForDaily ? 'checkmark-circle' : 'sparkles-outline'}
                size={18}
                color={colors.accent}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.dailySourceTitle}>
                  {usingFavoritesForDaily
                    ? 'Daily rotation draws from your Favorites'
                    : 'Use Favorites for Daily Auto-Change'}
                </Text>
                <Text style={styles.dailySourceSub}>
                  {usingFavoritesForDaily
                    ? 'Tap to switch back to Iconic Masterpieces'
                    : `Rotate daily through your ${favorites.length} saved artworks`}
                </Text>
              </View>
            </Pressable>
          )}

          <FlatList
            data={favorites}
            key="favorites-grid"
            keyExtractor={(item) => item.id}
            numColumns={2}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.gridContent}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <ArtworkCard
                artwork={item}
                isFavorite={isFavorite(item.id)}
                onPress={() => onSelectArtwork(item)}
                onToggleFavorite={() => toggleFavorite(item)}
              />
            )}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <Ionicons name="heart-outline" size={38} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>No saved artworks yet</Text>
                <Text style={styles.emptyText}>
                  Tap the heart on any painting in Today or Explore to curate your personal
                  wallpaper gallery.
                </Text>
              </View>
            }
          />
        </>
      ) : (
        <FlatList
          data={history}
          key="history-list"
          keyExtractor={(item, idx) => `${item.artwork.id}-${item.appliedAt}-${idx}`}
          contentContainerStyle={styles.historyList}
          showsVerticalScrollIndicator={false}
          renderItem={renderHistoryRow}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="time-outline" size={38} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>No wallpaper history yet</Text>
              <Text style={styles.emptyText}>
                Artworks you apply manually or via daily auto-rotation will appear here.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    paddingHorizontal: spacing.lg,
    gap: 6,
    marginBottom: 12,
  },
  screenTitle: {
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  screenSubtitle: {
    color: colors.textSecondary,
    fontSize: 13,
  },
  segmented: {
    marginTop: 10,
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: radii.sm + 2,
  },
  segBtnActive: {
    backgroundColor: colors.surfaceElevated,
  },
  segText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  segTextActive: {
    color: colors.textPrimary,
  },
  dailySourceBanner: {
    marginHorizontal: spacing.lg,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  dailySourceTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  dailySourceSub: {
    color: colors.textSecondary,
    fontSize: 11.5,
    marginTop: 1,
  },
  gridContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 28,
    gap: 12,
  },
  gridRow: {
    gap: 12,
  },
  historyList: {
    paddingHorizontal: spacing.lg,
    paddingBottom: 28,
    gap: 10,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: 10,
  },
  historyThumb: {
    width: 56,
    height: 70,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceElevated,
  },
  historyMeta: {
    flex: 1,
    gap: 3,
  },
  historyTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  historyArtist: {
    color: colors.textSecondary,
    fontSize: 12.5,
  },
  historyTags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 3,
    flexWrap: 'wrap',
  },
  miniTag: {
    backgroundColor: colors.surfaceElevated,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  miniTagText: {
    color: colors.accent,
    fontSize: 10.5,
    fontWeight: '600',
  },
  historyTime: {
    color: colors.textMuted,
    fontSize: 11,
  },
  emptyState: {
    paddingVertical: 64,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
  emptyText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 270,
    lineHeight: 19,
  },
});
