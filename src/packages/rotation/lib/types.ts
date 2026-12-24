import type { Artwork, CuratedCollectionId } from '../../catalog';
import type { FramingMode, WallpaperTarget } from '../../wallpaper/specs';

export type { FramingMode, WallpaperTarget };

export type RotationCollectionId = CuratedCollectionId | 'favorites';

export interface DailyScheduleConfig {
  enabled: boolean;
  hour: number; // 0-23
  minute: number; // 0-59
  target: WallpaperTarget;
  framing: FramingMode;
  showCaption: boolean;
  collection: RotationCollectionId;
  wifiOnly: boolean;
  preferPortrait: boolean;
}

export interface AppliedWallpaperRecord {
  artwork: Artwork;
  appliedAt: string; // ISO timestamp
  target: WallpaperTarget;
  framing: FramingMode;
  source: 'manual' | 'daily_auto';
}

export interface ScheduleStatus {
  enabled: boolean;
  nativeSupported: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastArtworkId: string | null;
  lastArtworkTitle: string | null;
  lastError: string | null;
}

export const DEFAULT_SCHEDULE_CONFIG: DailyScheduleConfig = {
  enabled: true,
  hour: 7,
  minute: 0,
  target: 'both',
  framing: 'cover',
  showCaption: false,
  collection: 'masterpieces',
  wifiOnly: false,
  preferPortrait: false,
};
