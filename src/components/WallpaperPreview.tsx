import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useMemo } from 'react';
import { Platform, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import type { Artwork } from '../packages/catalog';
import type { FramingMode } from '../packages/rotation/schedule';
import { colors } from '../theme/tokens';

interface WallpaperPreviewProps {
  artwork: Artwork;
  framing: FramingMode;
  showCaption: boolean;
  showLockClock?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}

function darkenHex(hex: string, ratio: number = 0.72): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#141418';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return '#141418';

  const mix = (c: number, target: number) =>
    Math.round(c * (1 - ratio) + target * ratio)
      .toString(16)
      .padStart(2, '0');
  return `#${mix(r, 14)}${mix(g, 14)}${mix(b, 18)}`;
}

export function WallpaperPreview({
  artwork,
  framing,
  showCaption,
  showLockClock = false,
  style,
  compact = false,
}: WallpaperPreviewProps) {
  const matteBg = useMemo(
    () => darkenHex(artwork.dominantColor, 0.72),
    [artwork.dominantColor]
  );

  const now = useMemo(() => new Date(), []);
  const clockLabel = useMemo(() => {
    const h = now.getHours();
    const m = String(now.getMinutes()).padStart(2, '0');
    const displayH = h % 12 === 0 ? 12 : h % 12;
    return `${displayH}:${m}`;
  }, [now]);

  const dateLabel = useMemo(() => {
    return now.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }, [now]);

  return (
    <View style={[styles.container, style, framing === 'matte' && { backgroundColor: matteBg }]}>
      {framing === 'cover' && (
        <Image
          source={{ uri: artwork.imageUrl }}
          placeholder={{ uri: artwork.thumbnailUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={320}
        />
      )}

      {framing === 'blur' && (
        <>
          <Image
            source={{ uri: artwork.thumbnailUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            blurRadius={Platform.OS === 'android' ? 18 : 26}
            transition={250}
          />
          <View style={styles.blurScrim} />
          <View style={[styles.framedStage, compact && styles.framedStageCompact]}>
            <View style={styles.blurArtWrap}>
              <Image
                source={{ uri: artwork.imageUrl }}
                placeholder={{ uri: artwork.thumbnailUrl }}
                style={styles.containedArt}
                contentFit="contain"
                transition={320}
              />
            </View>
          </View>
        </>
      )}

      {framing === 'matte' && (
        <View style={[styles.framedStage, compact && styles.framedStageCompact]}>
          <View style={[styles.matteFrame, compact && styles.matteFrameCompact]}>
            <Image
              source={{ uri: artwork.imageUrl }}
              placeholder={{ uri: artwork.thumbnailUrl }}
              style={[
                styles.matteArt,
                artwork.aspectRatio ? { aspectRatio: artwork.aspectRatio } : { aspectRatio: 1 },
              ]}
              contentFit="contain"
              transition={320}
            />
          </View>
        </View>
      )}

      {showLockClock && (
        <LinearGradient
          colors={['rgba(8,8,12,0.58)', 'rgba(8,8,12,0.18)', 'transparent']}
          style={styles.clockOverlay}
          pointerEvents="none"
        >
          <Text style={[styles.lockDate, compact && styles.lockDateCompact]}>
            {dateLabel}
          </Text>
          <Text style={[styles.lockClock, compact && styles.lockClockCompact]}>
            {clockLabel}
          </Text>
        </LinearGradient>
      )}

      {showCaption && (
        <LinearGradient
          colors={['transparent', 'rgba(8,8,12,0.78)']}
          style={styles.captionOverlay}
          pointerEvents="none"
        >
          <Text style={styles.captionTitle} numberOfLines={1}>
            {artwork.title}
          </Text>
          <Text style={styles.captionSubtitle} numberOfLines={1}>
            {artwork.artist}
            {artwork.date ? ` · ${artwork.date}` : ''}
          </Text>
        </LinearGradient>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    backgroundColor: '#121216',
    position: 'relative',
  },
  blurScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(10, 10, 14, 0.42)',
  },
  framedStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingTop: 68,
    paddingBottom: 56,
  },
  framedStageCompact: {
    paddingHorizontal: 14,
    paddingTop: 42,
    paddingBottom: 30,
  },
  blurArtWrap: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  containedArt: {
    width: '100%',
    height: '100%',
  },
  matteFrame: {
    maxWidth: '94%',
    maxHeight: '86%',
    padding: 10,
    backgroundColor: colors.matteLight,
    borderRadius: 4,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matteFrameCompact: {
    padding: 6,
  },
  matteArt: {
    width: '100%',
    maxHeight: '100%',
    backgroundColor: '#222',
  },
  clockOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 34,
    paddingBottom: 28,
    alignItems: 'center',
  },
  lockDate: {
    color: 'rgba(244, 239, 230, 0.92)',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.4,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 1 },
  },
  lockDateCompact: {
    fontSize: 11,
  },
  lockClock: {
    color: '#FFFFFF',
    fontSize: 58,
    fontWeight: '300',
    letterSpacing: -1.5,
    marginTop: -2,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 2 },
  },
  lockClockCompact: {
    fontSize: 40,
  },
  captionOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingTop: 42,
    paddingBottom: 22,
    paddingHorizontal: 20,
  },
  captionTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  captionSubtitle: {
    color: colors.accent,
    fontSize: 12,
    marginTop: 2,
    letterSpacing: 0.2,
  },
});
