import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DISPLAY_TARGETS,
  FRAMING_STYLES,
  MATTE_COMPOSITION_SPEC,
  darkenMatteHex,
  getDisplayTargetSpec,
  getFramingStyleSpec,
  isFramingMode,
  isWallpaperTarget,
} from '../specs';

test('exposes canonical ordered Framing Style specs matching domain vocabulary', () => {
  assert.deepEqual(FRAMING_STYLES, [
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
  ]);

  assert.equal(getFramingStyleSpec('cover').label, 'Fill');
  assert.equal(getFramingStyleSpec('matte').label, 'Museum Matte');
  assert.equal(getFramingStyleSpec('blur').label, 'Ambient Blur');
  assert.equal(getFramingStyleSpec('blur').shortLabel, 'Blur');
  assert.equal(getFramingStyleSpec('unknown-framing').id, 'cover');

  assert.equal(isFramingMode('cover'), true);
  assert.equal(isFramingMode('matte'), true);
  assert.equal(isFramingMode('blur'), true);
  assert.equal(isFramingMode('crop'), false);
  assert.equal(isFramingMode(null), false);
});

test('exposes canonical ordered Display Target specs with confirmation phrasing', () => {
  assert.deepEqual(DISPLAY_TARGETS, [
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
  ]);

  assert.equal(getDisplayTargetSpec('both').confirmationLabel, 'Home & Lock screen');
  assert.equal(getDisplayTargetSpec('lock').confirmationLabel, 'Lock screen');
  assert.equal(getDisplayTargetSpec('home').confirmationLabel, 'Home screen');
  assert.equal(getDisplayTargetSpec('unexpected').id, 'both');

  assert.equal(isWallpaperTarget('both'), true);
  assert.equal(isWallpaperTarget('home'), true);
  assert.equal(isWallpaperTarget('lock'), true);
  assert.equal(isWallpaperTarget('desktop'), false);
  assert.equal(isWallpaperTarget(undefined), false);
});

test('exposes shared Museum Matte visual tokens and deterministic hex darkening', () => {
  assert.deepEqual(MATTE_COMPOSITION_SPEC, {
    borderColor: '#EFEAE0',
    darkenRatio: 0.72,
    fallbackBackgroundColor: '#141418',
    defaultMatteSourceColor: '#16161B',
    darkBlendTarget: { r: 14, g: 14, b: 18 },
  });

  // Pure white (#FFFFFF) blended 72% toward rgb(14, 14, 18):
  // r = round(255 * 0.28 + 14 * 0.72) = round(81.48) = 81 (0x51)
  // g = 81 (0x51)
  // b = round(255 * 0.28 + 18 * 0.72) = round(84.36) = 84 (0x54)
  assert.equal(darkenMatteHex('#FFFFFF'), '#515154');
  assert.equal(darkenMatteHex('  ffffff  '), '#515154');
  assert.equal(darkenMatteHex('#FFFFFF', Number.NaN), '#515154');
  assert.equal(darkenMatteHex('#FFFFFF', 0), '#ffffff');
  assert.equal(darkenMatteHex('#FFFFFF', -0.5), '#ffffff');
  assert.equal(darkenMatteHex('#FFFFFF', 1), '#0e0e12');
  assert.equal(darkenMatteHex('#FFFFFF', 2), '#0e0e12');
  assert.equal(darkenMatteHex('invalid'), '#141418');
  assert.equal(darkenMatteHex(''), '#141418');
  assert.equal(darkenMatteHex('#FFF'), '#141418');
  assert.equal(darkenMatteHex('#80FFFFFF'), '#141418');
  assert.equal(darkenMatteHex('#GGGGGG'), '#141418');
});
