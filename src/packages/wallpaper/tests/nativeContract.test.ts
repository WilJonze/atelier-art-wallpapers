import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { getCollectionById } from '../../catalog';
import {
  DISPLAY_TARGETS,
  FRAMING_STYLES,
  MATTE_COMPOSITION_SPEC,
} from '../specs';

const MODULE_ROOT = path.resolve(process.cwd(), 'modules/expo-art-wallpaper');
const KOTLIN_ROOT = path.join(
  MODULE_ROOT,
  'android/src/main/java/expo/modules/artwallpaper'
);

function readFile(relativeToModuleRoot: string): string {
  return fs.readFileSync(path.join(MODULE_ROOT, relativeToModuleRoot), 'utf8');
}

function readKotlin(filename: string): string {
  return fs.readFileSync(path.join(KOTLIN_ROOT, filename), 'utf8');
}

test('Android Kotlin WallpaperContract matches TypeScript Framing Style, Display Target, and Museum Matte specs', () => {
  const contractKt = readKotlin('WallpaperContract.kt');

  for (const framing of FRAMING_STYLES) {
    assert.match(
      contractKt,
      new RegExp(`"${framing.id}"`),
      `WallpaperContract.kt must declare Framing Style wire value "${framing.id}"`
    );
  }

  for (const target of DISPLAY_TARGETS) {
    assert.match(
      contractKt,
      new RegExp(`"${target.id}"`),
      `WallpaperContract.kt must declare Display Target wire value "${target.id}"`
    );
  }

  const masterpiecesQuery = getCollectionById('masterpieces').aicQuery;
  assert.ok(
    contractKt.includes(`const val DEFAULT_FALLBACK_QUERY = "${masterpiecesQuery}"`),
    'WallpaperContract.kt DEFAULT_FALLBACK_QUERY must match catalog masterpieces aicQuery'
  );
  assert.ok(
    contractKt.includes(`const val MATTE_BORDER_COLOR = "${MATTE_COMPOSITION_SPEC.borderColor}"`),
    'WallpaperContract.kt MATTE_BORDER_COLOR must match TypeScript MATTE_COMPOSITION_SPEC.borderColor'
  );
  assert.ok(
    contractKt.includes(`const val MATTE_DARKEN_RATIO = ${MATTE_COMPOSITION_SPEC.darkenRatio}f`),
    'WallpaperContract.kt MATTE_DARKEN_RATIO must match TypeScript MATTE_COMPOSITION_SPEC.darkenRatio'
  );
  assert.ok(
    contractKt.includes(
      `const val MATTE_FALLBACK_BACKGROUND_COLOR = "${MATTE_COMPOSITION_SPEC.fallbackBackgroundColor}"`
    ),
    'WallpaperContract.kt MATTE_FALLBACK_BACKGROUND_COLOR must match TypeScript MATTE_COMPOSITION_SPEC.fallbackBackgroundColor'
  );
  assert.ok(
    contractKt.includes(
      `const val DEFAULT_MATTE_SOURCE_COLOR = "${MATTE_COMPOSITION_SPEC.defaultMatteSourceColor}"`
    ),
    'WallpaperContract.kt DEFAULT_MATTE_SOURCE_COLOR must match TypeScript MATTE_COMPOSITION_SPEC.defaultMatteSourceColor'
  );
  assert.ok(
    contractKt.includes(
      `const val MATTE_DARK_BLEND_RED = ${MATTE_COMPOSITION_SPEC.darkBlendTarget.r}f`
    )
  );
  assert.ok(
    contractKt.includes(
      `const val MATTE_DARK_BLEND_GREEN = ${MATTE_COMPOSITION_SPEC.darkBlendTarget.g}f`
    )
  );
  assert.ok(
    contractKt.includes(
      `const val MATTE_DARK_BLEND_BLUE = ${MATTE_COMPOSITION_SPEC.darkBlendTarget.b}f`
    )
  );
});

test('Android Kotlin module and JS bridge sync fallbackQuery, drop duplicated collection queries, and remove orphaned cancelDailyRotationAsync', () => {
  const indexTs = readFile('index.ts');
  const moduleKt = readKotlin('ExpoArtWallpaperModule.kt');
  const workerKt = readKotlin('DailyWallpaperWorker.kt');
  const prefsKt = readKotlin('WallpaperPrefs.kt');
  const applierKt = readKotlin('WallpaperApplier.kt');
  const rendererKt = readKotlin('WallpaperRenderer.kt');

  assert.match(indexTs, /fallbackQuery:\s*string;/);
  assert.equal(indexTs.includes('cancelDailyRotationAsync'), false);

  assert.equal(
    moduleKt.includes('cancelDailyRotationAsync'),
    false,
    'ExpoArtWallpaperModule.kt must not keep orphaned cancelDailyRotationAsync'
  );
  assert.ok(
    moduleKt.includes('configMap["fallbackQuery"]'),
    'ExpoArtWallpaperModule.kt must read fallbackQuery from scheduleDailyRotationAsync config'
  );
  assert.ok(moduleKt.includes('DisplayTarget.fromWireValue'));
  assert.ok(moduleKt.includes('FramingStyle.fromWireValue'));

  assert.equal(
    workerKt.includes('collectionToQuery'),
    false,
    'DailyWallpaperWorker.kt must not duplicate a hardcoded collectionToQuery lookup table'
  );
  assert.ok(
    workerKt.includes('config.fallbackQuery'),
    'DailyWallpaperWorker.kt must use persisted config.fallbackQuery'
  );
  assert.ok(workerKt.includes('WallpaperContract.FAVORITES_COLLECTION'));

  assert.ok(prefsKt.includes('val fallbackQuery: String'));
  assert.ok(prefsKt.includes('KEY_FALLBACK_QUERY'));
  assert.ok(prefsKt.includes('DisplayTarget.fromWireValue'));
  assert.ok(prefsKt.includes('FramingStyle.fromWireValue'));

  assert.ok(applierKt.includes('DisplayTarget.fromWireValue'));
  assert.ok(rendererKt.includes('FramingStyle.fromWireValue'));
  assert.ok(rendererKt.includes('WallpaperContract.MATTE_BORDER_COLOR'));
  assert.equal(
    rendererKt.includes('#F1ECE2'),
    false,
    'WallpaperRenderer.kt must not retain drifted #F1ECE2 mat border hex'
  );
});
