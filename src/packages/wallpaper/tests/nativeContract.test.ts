import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  getCollectionById,
  getCollections,
  getNativeArtworkImageHeaders,
} from '../../catalog';
import {
  DISPLAY_TARGETS,
  FRAMING_STYLES,
  MATTE_COMPOSITION_SPEC,
} from '../specs';

// Compiled test files live in .test-dist/packages/wallpaper/tests/, four levels below repo root.
const REPO_ROOT = path.resolve(__dirname, '../../../..');
const MODULE_ROOT = path.join(REPO_ROOT, 'modules/expo-art-wallpaper');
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

function extractKotlinEnumWireValues(source: string, enumName: string): string[] {
  const enumMatch = source.match(
    new RegExp(`enum class ${enumName}\\([^)]*\\)\\s*\\{([\\s\\S]*?);`)
  );
  assert.ok(enumMatch, `Expected enum class ${enumName} declaration in WallpaperContract.kt`);
  const entries = [...enumMatch[1].matchAll(/[A-Z_]+\("([^"]+)"\)/g)].map(
    (match) => match[1]
  );
  return entries;
}

function extractTsInterfaceKeys(source: string, interfaceName: string): string[] {
  const ifaceMatch = source.match(
    new RegExp(`export interface ${interfaceName}\\s*\\{([\\s\\S]*?)\\n\\}`)
  );
  assert.ok(ifaceMatch, `Expected export interface ${interfaceName} in modules/expo-art-wallpaper/index.ts`);
  return [...ifaceMatch[1].matchAll(/^\s*([a-zA-Z0-9_]+)\??:\s/gm)].map(
    (match) => match[1]
  );
}

function extractTsInterfaceMethods(source: string, interfaceName: string): string[] {
  const ifaceMatch = source.match(
    new RegExp(`export interface ${interfaceName}\\s*\\{([\\s\\S]*?)\\n\\}`)
  );
  assert.ok(ifaceMatch, `Expected export interface ${interfaceName} in modules/expo-art-wallpaper/index.ts`);
  return [...ifaceMatch[1].matchAll(/^\s*([a-zA-Z0-9_]+)\(/gm)].map((match) => match[1]);
}

function extractKotlinRegisteredFunctions(source: string): string[] {
  return [...source.matchAll(/(?:Async)?Function\("([^"]+)"\)/g)].map((match) => match[1]);
}

test('Android Kotlin WallpaperContract matches TypeScript Framing Style, Display Target, collection keys, and Museum Matte specs', () => {
  const contractKt = readKotlin('WallpaperContract.kt');

  const kotlinFramingValues = extractKotlinEnumWireValues(contractKt, 'FramingStyle');
  assert.deepEqual(
    kotlinFramingValues,
    FRAMING_STYLES.map((spec) => spec.id)
  );
  assert.match(contractKt, /enum class FramingStyle[\s\S]*?val DEFAULT = COVER/);

  const kotlinTargetValues = extractKotlinEnumWireValues(contractKt, 'DisplayTarget');
  assert.deepEqual(
    [...kotlinTargetValues].sort(),
    DISPLAY_TARGETS.map((spec) => spec.id).sort()
  );
  assert.match(contractKt, /enum class DisplayTarget[\s\S]*?val DEFAULT = BOTH/);

  assert.ok(contractKt.includes('const val DEFAULT_COLLECTION = "masterpieces"'));
  assert.ok(contractKt.includes('const val FAVORITES_COLLECTION = "favorites"'));

  const masterpiecesQuery = getCollectionById('masterpieces').aicQuery;
  assert.ok(
    contractKt.includes(`const val DEFAULT_FALLBACK_QUERY = "${masterpiecesQuery}"`),
    'WallpaperContract.kt DEFAULT_FALLBACK_QUERY must match catalog masterpieces aicQuery'
  );
  assert.ok(
    contractKt.includes(`const val MATTE_BORDER_COLOR = "${MATTE_COMPOSITION_SPEC.borderColor}"`)
  );
  assert.ok(
    contractKt.includes(`const val MATTE_DARKEN_RATIO = ${MATTE_COMPOSITION_SPEC.darkenRatio}f`)
  );
  assert.ok(
    contractKt.includes(
      `const val MATTE_FALLBACK_BACKGROUND_COLOR = "${MATTE_COMPOSITION_SPEC.fallbackBackgroundColor}"`
    )
  );
  assert.ok(
    contractKt.includes(
      `const val DEFAULT_MATTE_SOURCE_COLOR = "${MATTE_COMPOSITION_SPEC.defaultMatteSourceColor}"`
    )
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
  const nativeHeaders = getNativeArtworkImageHeaders();
  assert.match(
    contractKt,
    new RegExp(
      `const val IMAGE_REQUEST_USER_AGENT\\s*=\\s*"${nativeHeaders['User-Agent'].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`
    ),
    'WallpaperContract.kt must declare IMAGE_REQUEST_USER_AGENT matching TS native image User-Agent'
  );
  assert.match(
    contractKt,
    new RegExp(
      `const val IMAGE_REQUEST_ACCEPT\\s*=\\s*"${nativeHeaders.Accept.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`
    ),
    'WallpaperContract.kt must declare IMAGE_REQUEST_ACCEPT matching TS native image Accept header'
  );
});

test('Android Kotlin module bridge methods and wire payload keys match TypeScript declarations exactly', () => {
  const indexTs = readFile('index.ts');
  const moduleKt = readKotlin('ExpoArtWallpaperModule.kt');
  const prefsKt = readKotlin('WallpaperPrefs.kt');

  const tsBridgeMethods = extractTsInterfaceMethods(
    indexTs,
    'NativeExpoArtWallpaperModule'
  );
  const kotlinBridgeMethods = extractKotlinRegisteredFunctions(moduleKt);
  assert.deepEqual([...kotlinBridgeMethods].sort(), [...tsBridgeMethods].sort());
  assert.equal(kotlinBridgeMethods.includes('cancelDailyRotationAsync'), false);

  const applyKeys = extractTsInterfaceKeys(indexTs, 'NativeApplyWallpaperOptions');
  assert.deepEqual(applyKeys, [
    'artworkId',
    'imageUrl',
    'target',
    'framing',
    'showCaption',
    'title',
    'artist',
    'date',
    'matteColor',
  ]);
  for (const key of applyKeys) {
    assert.ok(
      moduleKt.includes(`options["${key}"]`),
      `ExpoArtWallpaperModule.kt must read options["${key}"] in applyWallpaperAsync`
    );
  }

  const scheduleKeys = extractTsInterfaceKeys(indexTs, 'NativeScheduleConfig');
  assert.deepEqual(scheduleKeys, [
    'enabled',
    'hour',
    'minute',
    'target',
    'framing',
    'showCaption',
    'collection',
    'fallbackQuery',
    'wifiOnly',
  ]);
  for (const key of scheduleKeys) {
    assert.ok(
      moduleKt.includes(`configMap["${key}"]`),
      `ExpoArtWallpaperModule.kt must read configMap["${key}"] in scheduleDailyRotationAsync`
    );
  }

  // Disable-via-schedule must still cancel unique periodic work
  assert.match(
    moduleKt,
    /if\s*\(!enabled\)\s*\{\s*workManager\.cancelUniqueWork\(DailyWallpaperWorker\.WORK_NAME\)/
  );

  // Queued Artwork JSON contract keys read by WallpaperPrefs
  for (const key of ['id', 'title', 'artist', 'date', 'imageUrl', 'dominantColor']) {
    assert.ok(
      prefsKt.includes(`obj.optString("${key}"`),
      `WallpaperPrefs.kt must read queued Artwork key "${key}"`
    );
  }
});

test('Android Kotlin worker, prefs, applier, and renderer use centralized WallpaperContract with zero drifted literals', () => {
  const workerKt = readKotlin('DailyWallpaperWorker.kt');
  const prefsKt = readKotlin('WallpaperPrefs.kt');
  const applierKt = readKotlin('WallpaperApplier.kt');
  const rendererKt = readKotlin('WallpaperRenderer.kt');

  assert.equal(workerKt.includes('collectionToQuery'), false);
  assert.ok(workerKt.includes('config.fallbackQuery'));
  assert.ok(workerKt.includes('WallpaperContract.FAVORITES_COLLECTION'));
  assert.ok(workerKt.includes('WallpaperContract.DEFAULT_FALLBACK_QUERY'));
  assert.ok(workerKt.includes('WallpaperContract.DEFAULT_MATTE_SOURCE_COLOR'));

  // No non-default Curated Collection IDs hardcoded in DailyWallpaperWorker.kt
  for (const collection of getCollections()) {
    if (collection.id === 'masterpieces') continue;
    assert.equal(
      workerKt.includes(`"${collection.id}"`),
      false,
      `DailyWallpaperWorker.kt must not hardcode Curated Collection "${collection.id}"`
    );
  }

  assert.ok(prefsKt.includes('val target: DisplayTarget'));
  assert.ok(prefsKt.includes('val framing: FramingStyle'));
  assert.ok(prefsKt.includes('val fallbackQuery: String'));
  assert.ok(prefsKt.includes('KEY_FALLBACK_QUERY'));
  assert.ok(prefsKt.includes('WallpaperContract.DEFAULT_MATTE_SOURCE_COLOR'));
  assert.equal(prefsKt.includes('#18181D'), false);
  assert.equal(workerKt.includes('#18181D'), false);

  assert.ok(applierKt.includes('target: DisplayTarget'));
  assert.ok(rendererKt.includes('val framing: FramingStyle = FramingStyle.DEFAULT'));
  assert.ok(rendererKt.includes('WallpaperContract.MATTE_BORDER_COLOR'));
  assert.ok(rendererKt.includes('WallpaperContract.MATTE_DARKEN_RATIO'));
  assert.ok(rendererKt.includes('WallpaperContract.MATTE_FALLBACK_BACKGROUND_COLOR'));
  assert.ok(rendererKt.includes('WallpaperContract.DEFAULT_MATTE_SOURCE_COLOR'));
  assert.ok(rendererKt.includes('WallpaperContract.MATTE_DARK_BLEND_RED'));
  assert.ok(rendererKt.includes('WallpaperContract.MATTE_DARK_BLEND_GREEN'));
  assert.ok(rendererKt.includes('WallpaperContract.MATTE_DARK_BLEND_BLUE'));
  assert.equal(rendererKt.includes('#F1ECE2'), false);

  // Native AIC worker requests thumbnail dimensions and chooses 843px for scans < 1686px
  assert.match(
    workerKt,
    /&fields=[^"]*thumbnail/,
    'DailyWallpaperWorker.kt must request thumbnail dimensions in AIC search fields'
  );
  assert.match(
    workerKt,
    /if\s*\(\s*thumbWidth\s+in\s+1\s+until\s+1686\s*\)\s*"843,"\s*else\s*"1686,"/,
    'DailyWallpaperWorker.kt must mirror TS <1686 -> 843px / >=1686 -> 1686px IIIF width rule'
  );

  assert.match(
    workerKt,
    /setRequestProperty\("User-Agent",\s*WallpaperContract\.IMAGE_REQUEST_USER_AGENT\)/,
    'DailyWallpaperWorker.kt must set User-Agent to WallpaperContract.IMAGE_REQUEST_USER_AGENT'
  );

  // Native downloader handles redirects manually against conn.url and enforces http/https schemes
  assert.match(rendererKt, /instanceFollowRedirects\s*=\s*false/);
  assert.match(
    rendererKt,
    /val resolved = URL\(conn\.url,\s*nextLocation\)/,
    'WallpaperRenderer.kt must resolve relative Location redirect headers against conn.url'
  );
  assert.match(
    rendererKt,
    /setRequestProperty\("User-Agent",\s*WallpaperContract\.IMAGE_REQUEST_USER_AGENT\)/,
    'WallpaperRenderer.kt must use WallpaperContract.IMAGE_REQUEST_USER_AGENT so AIC IIIF does not return HTTP 403'
  );
  assert.match(
    rendererKt,
    /setRequestProperty\("Accept",\s*WallpaperContract\.IMAGE_REQUEST_ACCEPT\)/,
    'WallpaperRenderer.kt must use WallpaperContract.IMAGE_REQUEST_ACCEPT'
  );
  assert.match(
    rendererKt,
    /resolved\.protocol != "http" && resolved\.protocol != "https"/,
    'WallpaperRenderer.kt must reject non-HTTP(S) redirect protocols'
  );
});

test('Web SPA public/index.html sets no-referrer policy for museum IIIF images', () => {
  const webHtmlPath = path.join(REPO_ROOT, 'public/index.html');
  assert.ok(fs.existsSync(webHtmlPath), 'public/index.html must exist for Web SPA referrer policy');
  const webHtml = fs.readFileSync(webHtmlPath, 'utf8');
  assert.match(webHtml, /<meta\s+name="referrer"\s+content="no-referrer"\s*\/?>/);
});

test('Android native module ships R8 consumer ProGuard rules for WorkManager and Atelier classes', () => {
  const buildGradle = readFile('android/build.gradle');
  assert.match(buildGradle, /consumerProguardFiles\s+["']consumer-rules\.pro["']/);

  const rules = readFile('android/consumer-rules.pro');
  assert.match(
    rules,
    /-keep class \* extends androidx\.room\.RoomDatabase\s*\{\s*(?:public\s+)?<init>\(\);\s*\}/
  );
  assert.match(
    rules,
    /-keep class androidx\.work\.impl\.WorkDatabase_Impl\s*\{\s*(?:public\s+)?<init>\(\);\s*\}/
  );
  assert.match(
    rules,
    /-keep class \* extends androidx\.work\.ListenableWorker\s*\{\s*public <init>\(android\.content\.Context,\s*androidx\.work\.WorkerParameters\);\s*\}/
  );
  assert.match(rules, /-keep class expo\.modules\.artwallpaper\.ExpoArtWallpaperModule\s*\{\s*\*;\s*\}/);
  assert.match(rules, /-keep class expo\.modules\.artwallpaper\.DailyWallpaperWorker\s*\{\s*\*;\s*\}/);
});
