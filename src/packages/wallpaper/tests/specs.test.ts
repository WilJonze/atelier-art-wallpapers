import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DISPLAY_TARGETS,
  FRAMING_STYLES,
  MATTE_COMPOSITION_SPEC,
  computeFramedArtSize,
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

test('computeFramedArtSize fits portrait, landscape, square, extreme, and invalid stage bounds cleanly', () => {
  // Portrait phone stage (300x400)
  assert.deepEqual(computeFramedArtSize(300, 400, 1.5), { width: 300, height: 200 });
  assert.deepEqual(computeFramedArtSize(300, 400, 0.5), { width: 200, height: 400 });
  assert.deepEqual(computeFramedArtSize(300, 400, 1), { width: 300, height: 300 });

  // Wide desktop stage (900x300) constrains height first
  assert.deepEqual(computeFramedArtSize(900, 300, 1.5), { width: 450, height: 300 });
  assert.deepEqual(computeFramedArtSize(900, 300, 0.75), { width: 225, height: 300 });

  // Extreme wide/tall aspect ratios never collapse to 0px or exceed stage bounds
  assert.deepEqual(computeFramedArtSize(300, 400, 4), { width: 300, height: 75 });
  assert.deepEqual(computeFramedArtSize(300, 400, 0.2), { width: 80, height: 400 });
  assert.deepEqual(computeFramedArtSize(300, 400, 1000), { width: 300, height: 1 });
  assert.deepEqual(computeFramedArtSize(300, 400, 0.001), { width: 1, height: 400 });

  // Fractional stage bounds floor safely without exceeding container dimensions
  assert.deepEqual(computeFramedArtSize(299.9, 399.9, 1.5), { width: 299, height: 199 });

  // Missing or invalid aspectRatio falls back to 1:1 square
  assert.deepEqual(computeFramedArtSize(300, 400, undefined), { width: 300, height: 300 });
  assert.deepEqual(computeFramedArtSize(300, 400, 0), { width: 300, height: 300 });
  assert.deepEqual(computeFramedArtSize(300, 400, -1.2), { width: 300, height: 300 });
  assert.deepEqual(computeFramedArtSize(300, 400, Number.NaN), { width: 300, height: 300 });
  assert.deepEqual(computeFramedArtSize(300, 400, Number.POSITIVE_INFINITY), {
    width: 300,
    height: 300,
  });

  // Zero, sub-pixel, negative, or non-finite stage returns zero size
  assert.deepEqual(computeFramedArtSize(0, 400, 1.25), { width: 0, height: 0 });
  assert.deepEqual(computeFramedArtSize(0.5, 400, 1.25), { width: 0, height: 0 });
  assert.deepEqual(computeFramedArtSize(300, 0, 1.25), { width: 0, height: 0 });
  assert.deepEqual(computeFramedArtSize(-50, 400, 1.25), { width: 0, height: 0 });
  assert.deepEqual(computeFramedArtSize(Number.NaN, 400, 1.25), { width: 0, height: 0 });
  assert.deepEqual(computeFramedArtSize(300, Number.POSITIVE_INFINITY, 1.25), {
    width: 0,
    height: 0,
  });
});
