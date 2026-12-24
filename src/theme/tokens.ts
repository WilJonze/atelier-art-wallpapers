import { MATTE_COMPOSITION_SPEC } from '../packages/wallpaper/specs';

export const colors = {
  bg: '#0B0B0E',
  surface: '#141419',
  surfaceElevated: '#1C1C24',
  surfaceGlass: 'rgba(18, 18, 24, 0.84)',
  border: 'rgba(244, 239, 230, 0.10)',
  borderStrong: 'rgba(212, 175, 106, 0.35)',
  textPrimary: '#F4EFE6',
  textSecondary: '#A8A39B',
  textMuted: '#6F6B64',
  accent: '#D4AF6A',
  accentSoft: 'rgba(212, 175, 106, 0.16)',
  accentText: '#11100E',
  success: '#6CC496',
  successSoft: 'rgba(108, 196, 150, 0.14)',
  danger: '#E07575',
  dangerSoft: 'rgba(224, 117, 117, 0.14)',
  matteLight: MATTE_COMPOSITION_SPEC.borderColor,
  matteDark: MATTE_COMPOSITION_SPEC.defaultMatteSourceColor,
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
};

export const radii = {
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
};
