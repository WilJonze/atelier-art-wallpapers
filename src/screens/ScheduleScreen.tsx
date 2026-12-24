import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAtelier } from '../context/AtelierContext';
import { getCollections } from '../packages/catalog';
import {
  computeNextRunDate,
  formatCountdown,
  formatTime12Hour,
  type RotationCollectionId,
} from '../packages/rotation/schedule';
import { DISPLAY_TARGETS, FRAMING_STYLES } from '../packages/wallpaper/specs';
import { colors, radii, spacing } from '../theme/tokens';

const TIME_PRESETS = [
  { label: '6:00 AM', hour: 6, minute: 0 },
  { label: '7:00 AM', hour: 7, minute: 0 },
  { label: '8:30 AM', hour: 8, minute: 30 },
  { label: '12:00 PM', hour: 12, minute: 0 },
  { label: '6:00 PM', hour: 18, minute: 0 },
  { label: '9:00 PM', hour: 21, minute: 0 },
];

export function ScheduleScreen() {
  const insets = useSafeAreaInsets();
  const {
    nativeSupported,
    schedule,
    scheduleStatus,
    favorites,
    applying,
    updateSchedule,
    runDailyRotationNow,
  } = useAtelier();

  const [testBanner, setTestBanner] = useState<{
    message: string;
    tone: 'success' | 'error';
  } | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!schedule.enabled) return;
    setNow(new Date());
    const timer = setInterval(() => {
      setNow(new Date());
    }, 30_000);
    return () => clearInterval(timer);
  }, [schedule.enabled]);

  const nextRunDate = useMemo(
    () => computeNextRunDate(schedule.hour, schedule.minute, now),
    [schedule.hour, schedule.minute, now]
  );

  const adjustTimeByMinutes = (deltaMinutes: number) => {
    const total = (schedule.hour * 60 + schedule.minute + deltaMinutes + 1440) % 1440;
    const nextHour = Math.floor(total / 60);
    const nextMinute = total % 60;
    updateSchedule({ hour: nextHour, minute: nextMinute });
  };

  const handleRunNow = async () => {
    try {
      const feedback = await runDailyRotationNow();
      setTestBanner({
        message: `${feedback.title}: ${feedback.message}`,
        tone: 'success',
      });
    } catch (error) {
      setTestBanner({
        message:
          error instanceof Error ? error.message : 'Unable to run Daily Rotation right now.',
        tone: 'error',
      });
    }
  };

  const collectionChoices: Array<{ id: RotationCollectionId; label: string }> = [
    ...getCollections().map((c) => ({ id: c.id, label: c.label })),
    {
      id: 'favorites',
      label: `My Favorites (${favorites.length})`,
    },
  ];

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 8, paddingBottom: 40 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={styles.screenTitle}>Daily Rotation</Text>
        <Text style={styles.screenSubtitle}>
          Automatically wake up to a new museum masterpiece every day
        </Text>
      </View>

      {/* Native Engine Status Card */}
      <View
        style={[
          styles.statusCard,
          nativeSupported ? styles.statusCardNative : styles.statusCardPreview,
        ]}
      >
        <View style={styles.statusHeader}>
          <Ionicons
            name={nativeSupported ? 'shield-checkmark' : 'information-circle'}
            size={20}
            color={nativeSupported ? colors.success : colors.accent}
          />
          <Text style={styles.statusTitle}>
            {nativeSupported
              ? 'Android Background Worker Ready'
              : 'Running in Preview Mode'}
          </Text>
        </View>
        <Text style={styles.statusBody}>
          {nativeSupported
            ? schedule.enabled
              ? `Next automatic update scheduled for ${formatTime12Hour(schedule.hour, schedule.minute)} (${formatCountdown(nextRunDate, now)}). Works even when Atelier is closed.`
              : 'Automatic daily wallpaper rotation is currently paused.'
            : 'All settings and queues are saved locally. Build and install the Android APK (Expo prebuild / EAS build) to activate Android WallpaperManager & daily WorkManager automation.'}
        </Text>
        {scheduleStatus.lastArtworkTitle && (
          <Text style={styles.statusMeta}>
            Last auto-applied: {scheduleStatus.lastArtworkTitle}
          </Text>
        )}
        {scheduleStatus.lastError && (
          <Text style={styles.statusError}>
            Last background error: {scheduleStatus.lastError}
          </Text>
        )}
      </View>

      {/* Master Toggle */}
      <View style={styles.card}>
        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Automatic Daily Wallpaper</Text>
            <Text style={styles.cardSub}>
              Uses Android WorkManager to refresh once every 24 hours
            </Text>
          </View>
          <Switch
            value={schedule.enabled}
            onValueChange={(val) => updateSchedule({ enabled: val })}
            trackColor={{ false: '#2A2A34', true: colors.accent }}
            thumbColor="#FFFFFF"
          />
        </View>
      </View>

      {/* Refresh Time Picker */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>REFRESH TIME</Text>
        <View style={styles.timeStepperRow}>
          <Pressable
            onPress={() => adjustTimeByMinutes(-30)}
            style={styles.stepBtn}
          >
            <Ionicons name="remove" size={18} color={colors.textPrimary} />
            <Text style={styles.stepBtnText}>30m</Text>
          </Pressable>

          <View style={styles.timeDisplay}>
            <Text style={styles.timeText}>
              {formatTime12Hour(schedule.hour, schedule.minute)}
            </Text>
            {schedule.enabled && (
              <Text style={styles.timeSub}>Next {formatCountdown(nextRunDate, now)}</Text>
            )}
          </View>

          <Pressable
            onPress={() => adjustTimeByMinutes(30)}
            style={styles.stepBtn}
          >
            <Ionicons name="add" size={18} color={colors.textPrimary} />
            <Text style={styles.stepBtnText}>30m</Text>
          </Pressable>
        </View>

        <View style={styles.presetGrid}>
          {TIME_PRESETS.map((preset) => {
            const active =
              schedule.hour === preset.hour && schedule.minute === preset.minute;
            return (
              <Pressable
                key={preset.label}
                onPress={() =>
                  updateSchedule({ hour: preset.hour, minute: preset.minute })
                }
                style={[styles.presetChip, active && styles.presetChipActive]}
              >
                <Text
                  style={[
                    styles.presetChipText,
                    active && styles.presetChipTextActive,
                  ]}
                >
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Display Target */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>DISPLAY TARGET</Text>
        <View style={styles.optionList}>
          {DISPLAY_TARGETS.map((targetSpec) => {
            const active = schedule.target === targetSpec.id;
            return (
              <Pressable
                key={targetSpec.id}
                onPress={() => updateSchedule({ target: targetSpec.id })}
                style={[styles.optionRow, active && styles.optionRowActive]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>{targetSpec.label}</Text>
                  <Text style={styles.optionDesc}>{targetSpec.description}</Text>
                </View>
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? colors.accent : colors.textMuted}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Default Framing Style */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>DEFAULT FRAMING STYLE</Text>
        <View style={styles.optionList}>
          {FRAMING_STYLES.map((styleSpec) => {
            const active = schedule.framing === styleSpec.id;
            return (
              <Pressable
                key={styleSpec.id}
                onPress={() => updateSchedule({ framing: styleSpec.id })}
                style={[styles.optionRow, active && styles.optionRowActive]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>{styleSpec.label}</Text>
                  <Text style={styles.optionDesc}>{styleSpec.description}</Text>
                </View>
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={active ? colors.accent : colors.textMuted}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Collection Source */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>DAILY COLLECTION SOURCE</Text>
        <View style={styles.collectionWrap}>
          {collectionChoices.map((col) => {
            const active = schedule.collection === col.id;
            return (
              <Pressable
                key={col.id}
                onPress={() => updateSchedule({ collection: col.id })}
                style={[styles.colChip, active && styles.colChipActive]}
              >
                <Text style={[styles.colChipText, active && styles.colChipTextActive]}>
                  {col.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Preferences */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>PREFERENCES</Text>

        <View style={styles.prefRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>Museum Placard Caption</Text>
            <Text style={styles.optionDesc}>
              Subtle artist &amp; title label near the bottom of the wallpaper
            </Text>
          </View>
          <Switch
            value={schedule.showCaption}
            onValueChange={(val) => updateSchedule({ showCaption: val })}
            trackColor={{ false: '#2A2A34', true: colors.accent }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={styles.divider} />

        <View style={styles.prefRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>Prefer Portrait Artworks</Text>
            <Text style={styles.optionDesc}>
              Prioritize vertical paintings that fill phone screens naturally
            </Text>
          </View>
          <Switch
            value={schedule.preferPortrait}
            onValueChange={(val) => updateSchedule({ preferPortrait: val })}
            trackColor={{ false: '#2A2A34', true: colors.accent }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={styles.divider} />

        <View style={styles.prefRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.optionTitle}>Wi-Fi Only Downloads</Text>
            <Text style={styles.optionDesc}>
              Only run background high-resolution updates on unmetered Wi-Fi
            </Text>
          </View>
          <Switch
            value={schedule.wifiOnly}
            onValueChange={(val) => updateSchedule({ wifiOnly: val })}
            trackColor={{ false: '#2A2A34', true: colors.accent }}
            thumbColor="#FFFFFF"
          />
        </View>
      </View>

      {/* Immediate Test Button */}
      {testBanner && (
        <View
          style={[
            styles.testBanner,
            testBanner.tone === 'error' && styles.testBannerError,
          ]}
        >
          <Ionicons
            name={testBanner.tone === 'error' ? 'alert-circle' : 'checkmark-circle'}
            size={18}
            color={testBanner.tone === 'error' ? colors.danger : colors.success}
          />
          <Text style={styles.testBannerText}>{testBanner.message}</Text>
        </View>
      )}

      <Pressable
        onPress={handleRunNow}
        disabled={applying}
        style={({ pressed }) => [
          styles.testBtn,
          pressed && { opacity: 0.88 },
          applying && { opacity: 0.65 },
        ]}
      >
        {applying ? (
          <ActivityIndicator color={colors.accent} size="small" />
        ) : (
          <Ionicons name="play-circle-outline" size={20} color={colors.accent} />
        )}
        <Text style={styles.testBtnText}>
          {applying ? 'Rotating Artwork…' : 'Test Daily Rotation Now'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: spacing.lg,
    gap: 14,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  header: {
    gap: 4,
    marginBottom: 4,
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
  statusCard: {
    borderRadius: radii.lg,
    padding: spacing.md + 2,
    borderWidth: 1,
    gap: 8,
  },
  statusCardNative: {
    backgroundColor: colors.successSoft,
    borderColor: 'rgba(108, 196, 150, 0.35)',
  },
  statusCardPreview: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.borderStrong,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusTitle: {
    color: colors.textPrimary,
    fontSize: 14.5,
    fontWeight: '700',
  },
  statusBody: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
    opacity: 0.9,
  },
  statusMeta: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '600',
  },
  statusError: {
    color: colors.danger,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md + 2,
    gap: 12,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardTitle: {
    color: colors.textPrimary,
    fontSize: 15.5,
    fontWeight: '600',
  },
  cardSub: {
    color: colors.textSecondary,
    fontSize: 12.5,
    marginTop: 2,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
  },
  timeStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  stepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepBtnText: {
    color: colors.textPrimary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  timeDisplay: {
    alignItems: 'center',
  },
  timeText: {
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: '600',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'Georgia' }),
  },
  timeSub: {
    color: colors.accent,
    fontSize: 12,
    marginTop: 2,
  },
  presetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  presetChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  presetChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  presetChipTextActive: {
    color: colors.accentText,
  },
  optionList: {
    gap: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  optionRowActive: {
    borderColor: colors.borderStrong,
    backgroundColor: colors.accentSoft,
  },
  optionTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  optionDesc: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  collectionWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  colChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceElevated,
    borderWidth: 1,
    borderColor: colors.border,
  },
  colChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  colChipText: {
    color: colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  colChipTextActive: {
    color: colors.accentText,
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
  },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colors.successSoft,
    borderColor: 'rgba(108, 196, 150, 0.3)',
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 12,
  },
  testBannerError: {
    backgroundColor: colors.dangerSoft,
    borderColor: 'rgba(224, 117, 117, 0.4)',
  },
  testBannerText: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
  },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radii.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  testBtnText: {
    color: colors.accent,
    fontSize: 14.5,
    fontWeight: '700',
  },
});
