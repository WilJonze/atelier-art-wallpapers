import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WallpaperPreview } from '../components/WallpaperPreview';
import { useAtelier } from '../context/AtelierContext';
import type { Artwork } from '../packages/catalog';
import { saveArtworkToDevice } from '../packages/wallpaper';
import {
  DISPLAY_TARGETS,
  FRAMING_STYLES,
  type FramingMode,
  type WallpaperTarget,
} from '../packages/wallpaper/specs';
import { colors, radii, spacing } from '../theme/tokens';

export interface WallpaperStudioScreenProps {
  artworkId: string;
  onClose: () => void;
  onReturnHome: () => void;
}

const FRAMING_ICONS: Record<FramingMode, keyof typeof Ionicons.glyphMap> = {
  cover: 'scan-outline',
  matte: 'easel-outline',
  blur: 'sparkles-outline',
};

export function WallpaperStudioScreen({
  artworkId,
  onClose,
  onReturnHome,
}: WallpaperStudioScreenProps) {
  const {
    ready,
    schedule,
    findArtworkById,
    isFavorite,
    toggleFavorite,
    applyWallpaper,
    setTodayArtworkDirectly,
    applying,
  } = useAtelier();

  const normalizedArtworkId = artworkId.trim();
  const liveArtwork = findArtworkById(normalizedArtworkId);

  // Retain the last resolved Artwork for the active route ID so un-favoriting a
  // persisted Favorite or refreshing the Rotation Queue never yanks Studio away.
  const [retainedEntry, setRetainedEntry] = useState<{
    id: string;
    artwork: Artwork;
  } | null>(() =>
    liveArtwork ? { id: normalizedArtworkId, artwork: liveArtwork } : null
  );

  useEffect(() => {
    setRetainedEntry((prev) => {
      if (liveArtwork) {
        if (prev && prev.id === normalizedArtworkId && prev.artwork === liveArtwork) {
          return prev;
        }
        return { id: normalizedArtworkId, artwork: liveArtwork };
      }
      return prev && prev.id !== normalizedArtworkId ? null : prev;
    });
  }, [liveArtwork, normalizedArtworkId]);

  const artwork =
    liveArtwork ??
    (retainedEntry?.id === normalizedArtworkId ? retainedEntry.artwork : undefined);

  const [framing, setFraming] = useState<FramingMode>(schedule.framing);
  const [target, setTarget] = useState<WallpaperTarget>(schedule.target);
  const [showCaption, setShowCaption] = useState<boolean>(schedule.showCaption);
  const [showLockClock, setShowLockClock] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    message: string;
    tone: 'success' | 'error';
  } | null>(null);
  const hasCustomizedRef = useRef(false);
  const activeArtworkIdRef = useRef(normalizedArtworkId);
  activeArtworkIdRef.current = normalizedArtworkId;

  useEffect(() => {
    hasCustomizedRef.current = false;
    setStatusBanner(null);
    setSaving(false);
  }, [normalizedArtworkId]);

  useEffect(() => {
    if (!hasCustomizedRef.current) {
      setFraming(schedule.framing);
      setTarget(schedule.target);
      setShowCaption(schedule.showCaption);
    }
  }, [normalizedArtworkId, ready, schedule.framing, schedule.target, schedule.showCaption]);

  if (!artwork) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={onClose}
            style={styles.iconBtn}
            hitSlop={10}
            accessibilityLabel="Close Wallpaper Studio"
          >
            <Ionicons name="close" size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>Wallpaper Studio</Text>
          <View style={styles.headerSpacer} />
        </View>

        {!ready ? (
          <View style={styles.fallbackState}>
            <ActivityIndicator color={colors.accent} size="large" />
            <Text style={styles.fallbackBody}>Loading artwork…</Text>
          </View>
        ) : (
          <View style={styles.fallbackState}>
            <Ionicons name="image-outline" size={42} color={colors.textMuted} />
            <Text style={styles.fallbackTitle}>Artwork unavailable</Text>
            <Text style={styles.fallbackBody}>
              This artwork is not in your Favorites, Wallpaper History, or current museum
              session.
            </Text>
            <Pressable onPress={onReturnHome} style={styles.fallbackBtn}>
              <Text style={styles.fallbackBtnText}>Back to Today</Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>
    );
  }

  const fav = isFavorite(artwork.id);

  const handleSelectFraming = (nextFraming: FramingMode) => {
    hasCustomizedRef.current = true;
    setFraming(nextFraming);
  };

  const handleSelectTarget = (nextTarget: WallpaperTarget) => {
    hasCustomizedRef.current = true;
    setTarget(nextTarget);
  };

  const handleToggleCaption = () => {
    hasCustomizedRef.current = true;
    setShowCaption((prev) => !prev);
  };

  const handleApply = async () => {
    const requestId = normalizedArtworkId;
    try {
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      const feedback = await applyWallpaper(artwork, {
        target,
        framing,
        showCaption,
      });
      if (activeArtworkIdRef.current === requestId) {
        setStatusBanner({
          message: `${feedback.title}: ${feedback.message}`,
          tone: 'success',
        });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to apply wallpaper.';
      if (activeArtworkIdRef.current === requestId) {
        setStatusBanner({ message: msg, tone: 'error' });
      }
    }
  };

  const handleSave = async () => {
    const requestId = normalizedArtworkId;
    setSaving(true);
    try {
      const res = await saveArtworkToDevice(artwork);
      if (activeArtworkIdRef.current === requestId) {
        setStatusBanner({
          message: res.message,
          tone: res.ok ? 'success' : 'error',
        });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not save artwork.';
      if (activeArtworkIdRef.current === requestId) {
        setStatusBanner({ message: msg, tone: 'error' });
      }
    } finally {
      if (activeArtworkIdRef.current === requestId) {
        setSaving(false);
      }
    }
  };

  const handlePinToday = async () => {
    const requestId = normalizedArtworkId;
    try {
      await setTodayArtworkDirectly(artwork);
      if (activeArtworkIdRef.current === requestId) {
        setStatusBanner({
          message: `Pinned "${artwork.title}" as Today's Masterpiece.`,
          tone: 'success',
        });
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to pin artwork as Today.';
      if (activeArtworkIdRef.current === requestId) {
        setStatusBanner({ message: msg, tone: 'error' });
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          onPress={onClose}
          style={styles.iconBtn}
          hitSlop={10}
          accessibilityLabel="Close Wallpaper Studio"
        >
          <Ionicons name="close" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Wallpaper Studio</Text>
        <Pressable
          onPress={() => toggleFavorite(artwork)}
          style={styles.iconBtn}
          hitSlop={10}
          accessibilityLabel={fav ? 'Remove from Favorites' : 'Add to Favorites'}
        >
          <Ionicons
            name={fav ? 'heart' : 'heart-outline'}
            size={22}
            color={fav ? colors.accent : colors.textPrimary}
          />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => setShowLockClock((prev) => !prev)}
          style={styles.phoneFrameOuter}
        >
          <WallpaperPreview
            artwork={artwork}
            framing={framing}
            showCaption={showCaption}
            showLockClock={showLockClock}
            style={styles.phonePreview}
            compact
          />
          <View style={styles.clockToggleHint}>
            <Ionicons
              name={showLockClock ? 'eye-outline' : 'eye-off-outline'}
              size={13}
              color={colors.textPrimary}
            />
            <Text style={styles.clockToggleText}>
              {showLockClock ? 'Tap preview to hide clock' : 'Tap preview to show clock'}
            </Text>
          </View>
        </Pressable>

        {statusBanner && (
          <View
            style={[
              styles.banner,
              statusBanner.tone === 'error' && styles.bannerError,
            ]}
          >
            <Ionicons
              name={statusBanner.tone === 'error' ? 'alert-circle' : 'checkmark-circle'}
              size={18}
              color={statusBanner.tone === 'error' ? colors.danger : colors.success}
            />
            <Text style={styles.bannerText}>{statusBanner.message}</Text>
          </View>
        )}

        {/* Framing Style Controls */}
        <View style={styles.controlSection}>
          <Text style={styles.sectionLabel}>FRAMING STYLE</Text>
          <View style={styles.segmentedRow}>
            {FRAMING_STYLES.map((styleSpec) => {
              const active = framing === styleSpec.id;
              return (
                <Pressable
                  key={styleSpec.id}
                  onPress={() => handleSelectFraming(styleSpec.id)}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                >
                  <Ionicons
                    name={FRAMING_ICONS[styleSpec.id]}
                    size={16}
                    color={active ? colors.accentText : colors.textSecondary}
                  />
                  <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>
                    {styleSpec.shortLabel}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Display Target + Placard */}
        <View style={styles.controlRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionLabel}>DISPLAY TARGET</Text>
            <View style={styles.chipRow}>
              {DISPLAY_TARGETS.map((targetSpec) => {
                const active = target === targetSpec.id;
                return (
                  <Pressable
                    key={targetSpec.id}
                    onPress={() => handleSelectTarget(targetSpec.id)}
                    style={[styles.smallChip, active && styles.smallChipActive]}
                  >
                    <Text style={[styles.smallChipText, active && styles.smallChipTextActive]}>
                      {targetSpec.shortLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View>
            <Text style={styles.sectionLabel}>PLACARD</Text>
            <Pressable
              onPress={handleToggleCaption}
              style={[styles.smallChip, showCaption && styles.smallChipActive]}
            >
              <Text style={[styles.smallChipText, showCaption && styles.smallChipTextActive]}>
                {showCaption ? 'Caption On' : 'Caption Off'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Primary Actions */}
        <Pressable
          onPress={handleApply}
          disabled={applying}
          style={({ pressed }) => [
            styles.primaryBtn,
            pressed && { opacity: 0.9 },
            applying && { opacity: 0.65 },
          ]}
        >
          {applying ? (
            <ActivityIndicator color={colors.accentText} size="small" />
          ) : (
            <Ionicons name="phone-portrait-outline" size={18} color={colors.accentText} />
          )}
          <Text style={styles.primaryBtnText}>
            {applying ? 'Rendering High-Res Wallpaper…' : 'Set as Wallpaper'}
          </Text>
        </Pressable>

        <View style={styles.secondaryRow}>
          <Pressable onPress={handleSave} disabled={saving} style={styles.secondaryBtn}>
            {saving ? (
              <ActivityIndicator color={colors.textPrimary} size="small" />
            ) : (
              <Ionicons name="download-outline" size={17} color={colors.textPrimary} />
            )}
            <Text style={styles.secondaryBtnText}>Save HD</Text>
          </Pressable>

          <Pressable onPress={handlePinToday} style={styles.secondaryBtn}>
            <Ionicons name="today-outline" size={17} color={colors.textPrimary} />
            <Text style={styles.secondaryBtnText}>Set as Today</Text>
          </Pressable>
        </View>

        {/* Museum Placard Metadata */}
        <View style={styles.placard}>
          <Text style={styles.museumTag}>{artwork.sourceName.toUpperCase()}</Text>
          <Text style={styles.artTitle}>{artwork.title}</Text>
          <Text style={styles.artArtist}>
            {artwork.artist} · {artwork.date}
          </Text>

          {artwork.description && (
            <Text style={styles.artDescription}>{artwork.description}</Text>
          )}

          <View style={styles.detailGrid}>
            <DetailRow label="Medium" value={artwork.medium} />
            {artwork.dimensions && <DetailRow label="Dimensions" value={artwork.dimensions} />}
            {artwork.style && <DetailRow label="Movement / Style" value={artwork.style} />}
            {artwork.department && <DetailRow label="Collection" value={artwork.department} />}
            <DetailRow label="License" value="Public Domain / CC0 Open Access" />
          </View>

          {artwork.museumUrl && (
            <Pressable
              onPress={() => Linking.openURL(artwork.museumUrl!)}
              style={styles.museumLink}
            >
              <Text style={styles.museumLinkText}>View catalog entry at museum</Text>
              <Ionicons name="open-outline" size={14} color={colors.accent} />
            </Pressable>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  headerSpacer: {
    width: 38,
    height: 38,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  fallbackState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: 12,
  },
  fallbackTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  fallbackBody: {
    color: colors.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 280,
  },
  fallbackBtn: {
    marginTop: 6,
    backgroundColor: colors.accent,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: radii.md,
  },
  fallbackBtnText: {
    color: colors.accentText,
    fontSize: 14,
    fontWeight: '700',
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: 42,
    gap: spacing.lg,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  phoneFrameOuter: {
    alignSelf: 'center',
    width: 240,
    aspectRatio: 9 / 19.2,
    borderRadius: 28,
    padding: 6,
    backgroundColor: '#1E1E26',
    borderWidth: 1.5,
    borderColor: 'rgba(244, 239, 230, 0.18)',
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  phonePreview: {
    flex: 1,
    borderRadius: 22,
  },
  clockToggleHint: {
    position: 'absolute',
    bottom: 14,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(11, 11, 14, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  clockToggleText: {
    color: colors.textPrimary,
    fontSize: 10.5,
    fontWeight: '500',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colors.successSoft,
    borderColor: 'rgba(108, 196, 150, 0.3)',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  bannerError: {
    backgroundColor: colors.dangerSoft,
    borderColor: 'rgba(224, 117, 117, 0.4)',
  },
  bannerText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  controlSection: {
    gap: 8,
  },
  controlRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  segmentLabel: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  segmentLabelActive: {
    color: colors.accentText,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
  },
  smallChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  smallChipActive: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accent,
  },
  smallChipText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  smallChipTextActive: {
    color: colors.accent,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    backgroundColor: colors.accent,
    paddingVertical: 15,
    borderRadius: radii.md,
  },
  primaryBtnText: {
    color: colors.accentText,
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: -6,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryBtnText: {
    color: colors.textPrimary,
    fontSize: 13.5,
    fontWeight: '600',
  },
  placard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 10,
  },
  museumTag: {
    color: colors.accent,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  artTitle: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  artArtist: {
    color: colors.textSecondary,
    fontSize: 14,
  },
  artDescription: {
    color: colors.textPrimary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 4,
    opacity: 0.9,
  },
  detailGrid: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 10,
  },
  detailRow: {
    gap: 2,
  },
  detailLabel: {
    color: colors.textMuted,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
  },
  detailValue: {
    color: colors.textPrimary,
    fontSize: 13.5,
  },
  museumLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  museumLinkText: {
    color: colors.accent,
    fontSize: 13.5,
    fontWeight: '600',
  },
});
