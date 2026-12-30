# Coding Standards

Concise repository standards enforced alongside `npm run check` during `/code-review`.

## Domain Language & Decisions

- Use canonical terms from [`GLOSSARY.md`](./GLOSSARY.md) in filenames, types, functions, test names, and issue titles. Do not drift into listed `_Avoid_` synonyms.
- Respect architectural decisions in [`docs/adr/`](./docs/adr/). If a change contradicts an ADR, surface the conflict explicitly and update or supersede the ADR rather than deviating silently.

## Deep Modules & Seams

- Business logic lives in deep modules under [`src/packages/`](./src/packages/README.md).
- Keep public interfaces small: define public interfaces and factories directly in focused root entry points (`catalog.ts`, `engine.ts`, `controller.ts`, `schedule.ts`, `specs.ts`), keep `index.ts` limited to app-wired defaults, hide implementation in `lib/`, and avoid exporting helpers that have no production caller.
- When consolidating duplicated labels, wire values, or visual tokens into a shared spec, grep across `src/packages/`, `src/screens/`, `src/components/`, and `modules/` (not only UI screens) so hidden duplicates do not survive.
- Do not introduce a port or adapter unless at least two real adapters exist (typically production + test).
- Screens and UI modules render state and forward user intent; they do not own **Rotation Queue** selection, museum query assembly, or storage serialization.
- Treat an error as caller cancellation only when the caller's `AbortSignal` is aborted (normalizing teardown errors to `AbortError`); let un-aborted per-archive aborts or timeouts degrade to archive-level errors so healthy **Museum Archives** still succeed.

## Testing

- Tests live in `src/packages/<name>/tests/` and exercise only the module's public entry points — never `lib/` internals.
- Assertions verify observable outcomes against independent literals or fixtures, never recomputed formulas.
- Every bug fix includes a regression test that fails before the fix and passes after it.
- Test overlapping mutations and startup-hydration races explicitly on any stateful module with async I/O.
- Keep test fakes isolated per seam: do not silently mirror state across seams (such as auto-caching fetched results in a fake catalog) when verifying a specific fallback lookup branch.
- Exercise every distinct adapter or branch promised by a multi-source contract (such as each **Museum Archive**'s pagination, partial outage, and cancellation paths), rather than only a single representative source.

## Expo & Native Android

- Verify Expo SDK APIs against installed package types or `npx @expo/agent-cli docs:search` instead of assuming older SDK APIs.
- Project explicit wire payloads at native bridge seams rather than forwarding wider domain objects.
- Keep cross-language wire values, bridge methods, and shared visual tokens in paired single-source contracts (`src/packages/wallpaper/specs.ts` and `WallpaperContract.kt`), use typed enums internally inside Kotlin rather than raw strings, and guard TS ↔ Kotlin parity with exact bidirectional contract tests (enum sets, registered bridge methods, and payload keys) instead of loose substring checks.
- Disambiguate zero-argument Expo Modules Kotlin coroutine handlers with an explicit return type and empty arrow (`.Coroutine<ReturnType> { -> ... }`) so Kotlin K2 never trips on the 0-arg vs. 1-arg `Coroutine` overload.
- Keep reflection-instantiated Android classes (Room/WorkManager `RoomDatabase` / `WorkDatabase_Impl`, `ListenableWorker` subclasses, `ExpoArtWallpaperModule`, and `DailyWallpaperWorker`) in `modules/expo-art-wallpaper/android/consumer-rules.pro`, and verify release APKs with R8 enabled (`minifyReleaseWithR8`) on an emulator before cutting a phone build.
- Keep `modules/expo-art-wallpaper` gracefully optional on Web and Expo Go (`requireOptionalNativeModule`); Preview Mode must never throw when the native module is absent.
- Do not add a second `SafeAreaProvider` in `src/app/_layout.tsx` (Expo Router already supplies one), and keep `unstable_settings.anchor` configured when root stacks present modal routes.
- Route screens addressed by ID must retain the active resolved **Artwork** while mounted so in-screen mutations (such as un-favoriting a persisted Favorite) never drop the user into an unavailable state.
- Never hardcode or commit secrets, tokens, or unverified third-party image URLs.

## Cross-Platform UI & Museum APIs

- Horizontal `ScrollView` filter strips inside flex columns must set `flexGrow: 0` and `flexShrink: 0` so `react-native-web` does not squash them alongside scrollable lists.
- `expo-image` containers inside centered flex parents must use explicit or measured dimensions (never `width: '100%'` inside a shrink-wrapped parent) and provide an `onError` fallback (`imageUrl` → `thumbnailUrl` → calm fallback surface).
- `useEffect` hooks that derive or retain state from props must use functional updaters (`setState(prev => ...)`) and must never list a state variable they unconditionally overwrite with a new object reference in their dependency array.
- Omit non-CORS-safelisted custom request headers (such as `AIC-User-Agent`) in browser DOM runtimes so museum WAFs do not block `OPTIONS` preflights, and keep `<meta name="referrer" content="no-referrer" />` in `public/index.html` so AIC IIIF images load on localhost Web.
