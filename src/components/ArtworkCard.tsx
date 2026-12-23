import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Artwork } from '../packages/catalog';
import { colors, radii, spacing } from '../theme/tokens';

interface ArtworkCardProps {
  artwork: Artwork;
  isFavorite: boolean;
  onPress: () => void;
  onToggleFavorite: () => void;
}

function sourceBadge(source: Artwork['source']): string {
  if (source === 'aic') return 'AIC';
  if (source === 'cleveland') return 'CMA';
  return 'MET';
}

export function ArtworkCard({
  artwork,
  isFavorite,
  onPress,
  onToggleFavorite,
}: ArtworkCardProps) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={[styles.imageWrap, { backgroundColor: artwork.dominantColor }]}>
        <Image
          source={{ uri: artwork.thumbnailUrl }}
          style={styles.image}
          contentFit="cover"
          transition={260}
        />
        <View style={styles.topRow}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{sourceBadge(artwork.source)}</Text>
          </View>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            hitSlop={10}
            style={styles.heartBtn}
          >
            <Ionicons
              name={isFavorite ? 'heart' : 'heart-outline'}
              size={16}
              color={isFavorite ? colors.accent : colors.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      <View style={styles.meta}>
        <Text style={styles.title} numberOfLines={1}>
          {artwork.title}
        </Text>
        <Text style={styles.artist} numberOfLines={1}>
          {artwork.artist}
        </Text>
        <Text style={styles.date} numberOfLines={1}>
          {artwork.date}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cardPressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  imageWrap: {
    width: '100%',
    aspectRatio: 0.82,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  topRow: {
    position: 'absolute',
    top: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    backgroundColor: 'rgba(11, 11, 14, 0.72)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: 'rgba(244, 239, 230, 0.14)',
  },
  badgeText: {
    color: colors.textPrimary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  heartBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(11, 11, 14, 0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: {
    padding: spacing.sm + 2,
    gap: 2,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  artist: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  date: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
});
