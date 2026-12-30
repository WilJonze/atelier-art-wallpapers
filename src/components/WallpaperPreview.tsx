import { Ionicons } from '@expo/vector-icons';
import { Image, type ImageLoadEventData } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  Platform,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { buildArtworkImageSource, type Artwork } from '../packages/catalog';
import {
  computeFramedArtSize,
  darkenMatteHex,
  MATTE_COMPOSITION_SPEC,
  type FramingMode,
} from '../packages/wallpaper/specs';
import { colors } from '../theme/tokens';

interface WallpaperPreviewProps {
  artwork: Artwork;
  framing: FramingMode;
  showCaption: boolean;
  showLockClock?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  reservedTop?: number;
  reservedBottom?: number;
  clockTopOffset?: number;
}

type ImageStage = 'high' | 'thumb' | 'failed';
type BackdropStage = 'thumb' | 'high' | 'failed';

export function WallpaperPreview({
  artwork,
  framing,
  showCaption,
  showLockClock = false,
  style,
  compact = false,
  reservedTop,
  reservedBottom,
  clockTopOffset,
}: WallpaperPreviewProps) {
  const matteBg = useMemo(
    () => darkenMatteHex(artwork.dominantColor),
    [artwork.dominantColor]
  );

  const artworkKey = `${artwork.id}|${artwork.imageUrl}|${artwork.thumbnailUrl}`;
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [mediaState, setMediaState] = useState<{
    key: string;
    imageStage: ImageStage;
    backdropStage: BackdropStage;
    naturalAspectRatio: number | null;
  }>({
    key: artworkKey,
    imageStage: 'high',
    backdropStage: 'thumb',
    naturalAspectRatio: null,
  });
  const [now, setNow] = useState(() => new Date());

  const activeMedia =
    mediaState.key === artworkKey
      ? mediaState
      : {
          key: artworkKey,
          imageStage: 'high' as ImageStage,
          backdropStage: 'thumb' as BackdropStage,
          naturalAspectRatio: null,
        };
  const { imageStage, backdropStage, naturalAspectRatio } = activeMedia;

  useEffect(() => {
    if (!showLockClock) return;
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
    }, 15_000);
    return () => clearInterval(timer);
  }, [showLockClock]);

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

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setContainerSize((prev) =>
      Math.abs(prev.width - width) < 1 && Math.abs(prev.height - height) < 1
        ? prev
        : { width, height }
    );
  };

  const handlePrimaryLoad = (event: ImageLoadEventData) => {
    const width = event?.source?.width;
    const height = event?.source?.height;
    if (
      typeof width === 'number' &&
      typeof height === 'number' &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width > 0 &&
      height > 0
    ) {
      const ratio = width / height;
      setMediaState((prev) => {
        const base =
          prev.key === artworkKey
            ? prev
            : {
                key: artworkKey,
                imageStage: 'high' as ImageStage,
                backdropStage: 'thumb' as BackdropStage,
                naturalAspectRatio: null,
              };
        if (base.naturalAspectRatio === ratio) return base;
        return { ...base, naturalAspectRatio: ratio };
      });
    }
  };

  const handlePrimaryError = () => {
    setMediaState((prev) => {
      const base =
        prev.key === artworkKey
          ? prev
          : {
              key: artworkKey,
              imageStage: 'high' as ImageStage,
              backdropStage: 'thumb' as BackdropStage,
              naturalAspectRatio: null,
            };
      const nextStage: ImageStage =
        base.imageStage === 'high' &&
        Boolean(artwork.thumbnailUrl) &&
        artwork.thumbnailUrl !== artwork.imageUrl
          ? 'thumb'
          : 'failed';
      return { ...base, imageStage: nextStage };
    });
  };

  const handleBackdropError = () => {
    setMediaState((prev) => {
      const base =
        prev.key === artworkKey
          ? prev
          : {
              key: artworkKey,
              imageStage: 'high' as ImageStage,
              backdropStage: 'thumb' as BackdropStage,
              naturalAspectRatio: null,
            };
      const nextStage: BackdropStage =
        base.backdropStage === 'thumb' &&
        Boolean(artwork.imageUrl) &&
        artwork.imageUrl !== artwork.thumbnailUrl
          ? 'high'
          : 'failed';
      return { ...base, backdropStage: nextStage };
    });
  };

  const primaryUri = imageStage === 'thumb' ? artwork.thumbnailUrl : artwork.imageUrl;
  const backdropUri = backdropStage === 'high' ? artwork.imageUrl : artwork.thumbnailUrl;
  const isWeb = Platform.OS === 'web';
  const primarySource = useMemo(
    () => buildArtworkImageSource(primaryUri, isWeb),
    [primaryUri, isWeb]
  );
  const placeholderSource = useMemo(
    () =>
      imageStage === 'high' &&
      Boolean(artwork.thumbnailUrl) &&
      artwork.thumbnailUrl !== artwork.imageUrl
        ? buildArtworkImageSource(artwork.thumbnailUrl, isWeb)
        : undefined,
    [imageStage, artwork.thumbnailUrl, artwork.imageUrl, isWeb]
  );
  const backdropSource = useMemo(
    () => buildArtworkImageSource(backdropUri, isWeb),
    [backdropUri, isWeb]
  );
  const effectiveAspectRatio = naturalAspectRatio ?? artwork.aspectRatio ?? 1;

  const padX = compact ? 14 : 24;
  const rawPadTop =
    reservedTop ?? (compact ? (showLockClock ? 88 : 28) : showLockClock ? 112 : 48);
  const rawPadBottom =
    reservedBottom ?? (compact ? (showCaption ? 74 : 44) : showCaption ? 88 : 56);
  const maxVerticalPad = containerSize.height > 0 ? containerSize.height * 0.72 : rawPadTop + rawPadBottom;
  const verticalPadSum = rawPadTop + rawPadBottom;
  const verticalScale =
    verticalPadSum > 0 && verticalPadSum > maxVerticalPad
      ? maxVerticalPad / verticalPadSum
      : 1;
  const padTop = Math.round(rawPadTop * verticalScale);
  const padBottom = Math.round(rawPadBottom * verticalScale);
  const mattePad = compact ? 6 : 10;

  const stageWidth = Math.max(0, containerSize.width - padX * 2);
  const stageHeight = Math.max(0, containerSize.height - padTop - padBottom);

  const matteArtSize = useMemo(
    () =>
      computeFramedArtSize(
        Math.max(0, stageWidth * 0.94 - mattePad * 2),
        Math.max(0, stageHeight * 0.92 - mattePad * 2),
        effectiveAspectRatio
      ),
    [stageWidth, stageHeight, mattePad, effectiveAspectRatio]
  );

  const blurArtSize = useMemo(
    () => computeFramedArtSize(stageWidth, stageHeight, effectiveAspectRatio),
    [stageWidth, stageHeight, effectiveAspectRatio]
  );

  const isFramedMode = framing === 'matte' || framing === 'blur';
  const activeFramedSize = framing === 'matte' ? matteArtSize : blurArtSize;
  const hasContainerLayout = containerSize.width > 0 && containerSize.height > 0;
  const hasMeasuredFramedSize =
    hasContainerLayout && activeFramedSize.width > 0 && activeFramedSize.height > 0;

  const primaryImageNode =
    imageStage === 'failed' ? (
      <View
        style={[
          styles.fallbackArt,
          isFramedMode && hasMeasuredFramedSize
            ? { width: activeFramedSize.width, height: activeFramedSize.height }
            : StyleSheet.absoluteFill,
        ]}
      >
        <Ionicons name="image-outline" size={compact ? 24 : 34} color={colors.textMuted} />
        <Text style={styles.fallbackTitle} numberOfLines={2}>
          {artwork.title}
        </Text>
        <Text style={styles.fallbackSubtitle} numberOfLines={1}>
          {artwork.artist}
        </Text>
      </View>
    ) : (
      <Image
        key={`${artwork.id}:${imageStage}`}
        source={primarySource}
        placeholder={placeholderSource}
        placeholderContentFit={framing === 'cover' ? 'cover' : 'contain'}
        recyclingKey={artwork.id}
        style={
          framing === 'cover'
            ? StyleSheet.absoluteFill
            : hasMeasuredFramedSize
              ? {
                  width: activeFramedSize.width,
                  height: activeFramedSize.height,
                  backgroundColor: '#1B1B22',
                }
              : styles.unmeasuredArt
        }
        contentFit={framing === 'cover' ? 'cover' : 'contain'}
        transition={180}
        onLoad={handlePrimaryLoad}
        onError={handlePrimaryError}
      />
    );

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.container,
        style,
        { backgroundColor: framing === 'matte' ? matteBg : '#121216' },
      ]}
    >
      {framing === 'blur' && (
        <>
          {backdropStage !== 'failed' ? (
            <Image
              key={`blur-bg:${artwork.id}:${backdropStage}`}
              source={backdropSource}
              recyclingKey={`blur-bg:${artwork.id}`}
              style={styles.blurBackdrop}
              contentFit="cover"
              blurRadius={Platform.OS === 'android' ? 18 : 26}
              transition={200}
              onError={handleBackdropError}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: matteBg }]} />
          )}
          <View style={styles.blurScrim} />
        </>
      )}

      <View
        style={
          framing === 'cover'
            ? StyleSheet.absoluteFill
            : [
                styles.framedStage,
                {
                  paddingHorizontal: padX,
                  paddingTop: padTop,
                  paddingBottom: padBottom,
                },
              ]
        }
      >
        <View
          style={
            framing === 'cover'
              ? StyleSheet.absoluteFill
              : framing === 'matte'
                ? [
                    styles.matteFrame,
                    { padding: mattePad },
                    !hasContainerLayout && styles.hiddenBeforeMeasure,
                  ]
                : [
                    styles.blurArtWrap,
                    !hasContainerLayout && styles.hiddenBeforeMeasure,
                  ]
          }
        >
          {primaryImageNode}
        </View>
      </View>

      {showLockClock && (
        <LinearGradient
          colors={['rgba(8,8,12,0.58)', 'rgba(8,8,12,0.18)', 'transparent']}
          style={[
            styles.clockOverlay,
            clockTopOffset !== undefined && { paddingTop: clockTopOffset },
          ]}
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
  blurBackdrop: {
    position: 'absolute',
    top: -32,
    right: -32,
    bottom: -32,
    left: -32,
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
  },
  blurArtWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  matteFrame: {
    backgroundColor: MATTE_COMPOSITION_SPEC.borderColor,
    borderRadius: 4,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unmeasuredArt: {
    width: 1,
    height: 1,
  },
  hiddenBeforeMeasure: {
    opacity: 0,
  },
  fallbackArt: {
    backgroundColor: '#181820',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 6,
  },
  fallbackTitle: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  fallbackSubtitle: {
    color: colors.textSecondary,
    fontSize: 11.5,
    textAlign: 'center',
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
