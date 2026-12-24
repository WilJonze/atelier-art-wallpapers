import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WallpaperPreview } from '../components/WallpaperPreview';
import { useAtelier } from '../context/AtelierContext';
import type { Artwork } from '../packages/catalog';
import { describeSchedule } from '../packages/rotation/schedule';
import { FRAMING_STYLES } from '../packages/wallpaper/specs';
import { colors, radii, spacing } from '../theme/tokens';

interface TodayScreenProps {
  onOpenStudio: (artwork: Artwork) => void;
  onOpenScheduleTab: () => void;
}

export function TodayScreen({ onOpenStudio, onOpenScheduleTab }: TodayScreenProps) {
  const insets = useSafeAreaInsets();
  const {
    todayArtwork,
    schedule,
    applying,
    refreshingDaily,
    isFavorite,
    toggleFavorite,
    shuffleTodayArtwork,
    applyWallpaper,
    updateSchedule,
  } = useAtelier();

  const [showLockClock, setShowLockClock] = useState(true);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  const fav = isFavorite(todayArtwork.id);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (message: string, tone: 'info' | 'error' = 'info') => {
    if (!isMountedRef.current) return;
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({ message, tone });
    toastTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) {
        setToast(null);
      }
      toastTimerRef.current = null;
    }, 4200);
  };

  const handleQuickApply = async () => {
    try {
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      const feedback = await applyWallpaper(todayArtwork);
      showToast(`${feedback.title} — ${feedback.message}`, 'info');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Unable to apply wallpaper.',
        'error'
      );
    }
  };

  const handleShuffle = async () => {
    try {
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
      await shuffleTodayArtwork();
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Unable to load next masterpiece.',
        'error'
      );
    }
  };

  return (
    <View style={styles.root}>
      {/* Live Full-Screen Wallpaper Preview */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => setShowLockClock((prev) => !prev)}
      >
        <WallpaperPreview
          artwork={todayArtwork}
          framing={schedule.framing}
          showCaption={false}
          showLockClock={showLockClock}
          clockTopOffset={insets.top + 54}
          reservedTop={showLockClock ? insets.top + 168 : insets.top + 64}
          reservedBottom={236}
          style={StyleSheet.absoluteFill}
        />
      </Pressable>

      {/* Top Bar: Schedule Pill & Preview Clock Toggle */}
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <View style={styles.topBarInner}>
          <Pressable onPress={onOpenScheduleTab} style={styles.schedulePill}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: schedule.enabled ? colors.success : colors.textMuted },
              ]}
            />
            <Text style={styles.schedulePillText} numberOfLines={1}>
              {describeSchedule(schedule)}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
          </Pressable>

          <Pressable
            onPress={() => setShowLockClock((prev) => !prev)}
            style={styles.roundGlassBtn}
            accessibilityLabel="Toggle lock screen clock preview"
          >
            <Ionicons
              name={showLockClock ? 'time-outline' : 'image-outline'}
              size={18}
              color={colors.textPrimary}
            />
          </Pressable>
        </View>
      </View>

      {/* Toast Notification */}
      {toast && (
        <View style={[styles.toastWrap, { top: insets.top + 62 }]}>
          <View style={[styles.toast, toast.tone === 'error' && styles.toastError]}>
            <Ionicons
              name={toast.tone === 'error' ? 'alert-circle' : 'sparkles'}
              size={15}
              color={toast.tone === 'error' ? colors.danger : colors.accent}
            />
            <Text style={styles.toastText}>{toast.message}</Text>
          </View>
        </View>
      )}

      {/* Bottom Gallery Placard & Actions */}
      <LinearGradient
        colors={['transparent', 'rgba(11,11,14,0.72)', 'rgba(11,11,14,0.96)']}
        style={styles.bottomGradient}
        pointerEvents="box-none"
      >
        <View style={styles.placardWrap}>
          <View style={styles.labelRow}>
            <Text style={styles.eyebrow}>TODAY&apos;S MASTERPIECE</Text>
            <View style={styles.framingPills}>
              {FRAMING_STYLES.map((styleSpec) => {
                const active = schedule.framing === styleSpec.id;
                return (
                  <Pressable
                    key={styleSpec.id}
                    onPress={() => updateSchedule({ framing: styleSpec.id })}
                    style={[styles.framingPill, active && styles.framingPillActive]}
                  >
                    <Text
                      style={[
                        styles.framingPillText,
                        active && styles.framingPillTextActive,
                      ]}
                    >
                      {styleSpec.shortLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Pressable onPress={() => onOpenStudio(todayArtwork)}>
            <Text style={styles.title} numberOfLines={2}>
              {todayArtwork.title}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {todayArtwork.artist} · {todayArtwork.date}
            </Text>
            <Text style={styles.museum} numberOfLines={1}>
              {todayArtwork.sourceName}
            </Text>
          </Pressable>

          <View style={styles.actionRow}>
            <Pressable
              onPress={handleQuickApply}
              disabled={applying}
              style={({ pressed }) => [
                styles.applyBtn,
                pressed && { opacity: 0.9 },
                applying && { opacity: 0.65 },
              ]}
            >
              {applying ? (
                <ActivityIndicator color={colors.accentText} size="small" />
              ) : (
                <Ionicons
                  name="phone-portrait-outline"
                  size={18}
                  color={colors.accentText}
                />
              )}
              <Text style={styles.applyBtnText}>
                {applying ? 'Applying…' : 'Set Wallpaper'}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleShuffle}
              disabled={refreshingDaily}
              style={styles.squareBtn}
              accessibilityLabel="Next masterpiece"
            >
              {refreshingDaily ? (
                <ActivityIndicator color={colors.textPrimary} size="small" />
              ) : (
                <Ionicons name="shuffle" size={20} color={colors.textPrimary} />
              )}
            </Pressable>

            <Pressable
              onPress={() => toggleFavorite(todayArtwork)}
              style={styles.squareBtn}
              accessibilityLabel="Favorite artwork"
            >
              <Ionicons
                name={fav ? 'heart' : 'heart-outline'}
                size={20}
                color={fav ? colors.accent : colors.textPrimary}
              />
            </Pressable>

            <Pressable
              onPress={() => onOpenStudio(todayArtwork)}
              style={styles.squareBtn}
              accessibilityLabel="Open wallpaper studio and artwork info"
            >
              <Ionicons name="options-outline" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: spacing.lg,
    zIndex: 10,
  },
  topBarInner: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  schedulePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(14, 14, 18, 0.76)',
    borderColor: 'rgba(244, 239, 230, 0.14)',
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.pill,
    maxWidth: '82%',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  schedulePillText: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  roundGlassBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(14, 14, 18, 0.76)',
    borderColor: 'rgba(244, 239, 230, 0.14)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastWrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 20,
  },
  toast: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(18, 18, 24, 0.94)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    padding: 12,
  },
  toastError: {
    borderColor: 'rgba(224, 117, 117, 0.5)',
    backgroundColor: 'rgba(34, 18, 20, 0.96)',
  },
  toastText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 12.5,
    lineHeight: 18,
  },
  bottomGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 96,
    paddingBottom: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  placardWrap: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    gap: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  eyebrow: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  framingPills: {
    flexDirection: 'row',
    backgroundColor: 'rgba(18, 18, 24, 0.8)',
    borderRadius: radii.pill,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  framingPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  framingPillActive: {
    backgroundColor: colors.accent,
  },
  framingPillText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  framingPillTextActive: {
    color: colors.accentText,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 27,
    fontWeight: '600',
    lineHeight: 33,
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 14.5,
    marginTop: 4,
  },
  museum: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 6,
  },
  applyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.accent,
    height: 48,
    borderRadius: radii.md,
  },
  applyBtnText: {
    color: colors.accentText,
    fontSize: 14.5,
    fontWeight: '700',
  },
  squareBtn: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    backgroundColor: 'rgba(24, 24, 32, 0.88)',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
