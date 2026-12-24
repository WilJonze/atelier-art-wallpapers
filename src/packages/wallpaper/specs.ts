export type FramingMode = 'cover' | 'matte' | 'blur';

export type WallpaperTarget = 'both' | 'home' | 'lock';

export interface FramingStyleSpec {
  readonly id: FramingMode;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
}

export interface DisplayTargetSpec {
  readonly id: WallpaperTarget;
  readonly label: string;
  readonly shortLabel: string;
  readonly confirmationLabel: string;
  readonly description: string;
}

export const FRAMING_STYLES: readonly FramingStyleSpec[] = [
  {
    id: 'cover',
    label: 'Fill',
    shortLabel: 'Fill',
    description: 'Edge-to-edge smart center crop',
  },
  {
    id: 'matte',
    label: 'Museum Matte',
    shortLabel: 'Matte',
    description: 'Uncropped artwork in archival gallery border',
  },
  {
    id: 'blur',
    label: 'Ambient Blur',
    shortLabel: 'Blur',
    description: 'Full painting over a soft blurred backdrop',
  },
] as const;

export const DISPLAY_TARGETS: readonly DisplayTargetSpec[] = [
  {
    id: 'both',
    label: 'Home & Lock',
    shortLabel: 'Both',
    confirmationLabel: 'Home & Lock screen',
    description: 'Refresh both screens daily',
  },
  {
    id: 'lock',
    label: 'Lock Screen',
    shortLabel: 'Lock',
    confirmationLabel: 'Lock screen',
    description: 'Keep home screen untouched',
  },
  {
    id: 'home',
    label: 'Home Screen',
    shortLabel: 'Home',
    confirmationLabel: 'Home screen',
    description: 'Keep lock screen untouched',
  },
] as const;

export const MATTE_COMPOSITION_SPEC = {
  borderColor: '#EFEAE0',
  darkenRatio: 0.72,
  fallbackBackgroundColor: '#141418',
  defaultMatteSourceColor: '#16161B',
  darkBlendTarget: { r: 14, g: 14, b: 18 },
} as const;

const FRAMING_STYLE_BY_ID = new Map<string, FramingStyleSpec>(
  FRAMING_STYLES.map((spec) => [spec.id, spec])
);

const DISPLAY_TARGET_BY_ID = new Map<string, DisplayTargetSpec>(
  DISPLAY_TARGETS.map((spec) => [spec.id, spec])
);

export function isFramingMode(value: unknown): value is FramingMode {
  return typeof value === 'string' && FRAMING_STYLE_BY_ID.has(value);
}

export function isWallpaperTarget(value: unknown): value is WallpaperTarget {
  return typeof value === 'string' && DISPLAY_TARGET_BY_ID.has(value);
}

export function getFramingStyleSpec(framing: FramingMode | string): FramingStyleSpec {
  return FRAMING_STYLE_BY_ID.get(framing) ?? FRAMING_STYLES[0];
}

export function getDisplayTargetSpec(target: WallpaperTarget | string): DisplayTargetSpec {
  return DISPLAY_TARGET_BY_ID.get(target) ?? DISPLAY_TARGETS[0];
}

export function darkenMatteHex(
  hex: string,
  ratio: number = MATTE_COMPOSITION_SPEC.darkenRatio
): string {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return MATTE_COMPOSITION_SPEC.fallbackBackgroundColor;
  }

  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);

  const clampedRatio = Number.isFinite(ratio)
    ? Math.min(1, Math.max(0, ratio))
    : MATTE_COMPOSITION_SPEC.darkenRatio;
  const { darkBlendTarget } = MATTE_COMPOSITION_SPEC;
  const mix = (channel: number, target: number) =>
    Math.round(channel * (1 - clampedRatio) + target * clampedRatio)
      .toString(16)
      .padStart(2, '0');

  return `#${mix(r, darkBlendTarget.r)}${mix(g, darkBlendTarget.g)}${mix(b, darkBlendTarget.b)}`;
}
