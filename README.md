# Atelier — Daily Fine Art Wallpapers

A museum-grade React Native + Expo mobile app (Android-first) that gathers ultra-high-resolution, public-domain masterpieces from major art museums and automatically refreshes your phone wallpaper every day.

## Features

- **Public-Domain Museum Open Access APIs** (free, legal, no API keys required):
  - **Art Institute of Chicago** (IIIF ultra-high-resolution archive)
  - **Cleveland Museum of Art** (Open Access CC0 print-resolution scans)
  - **The Metropolitan Museum of Art** (Open Access CC0 highlights)
- **Native Android Automatic Daily Wallpaper** (`modules/expo-art-wallpaper`):
  - Custom Kotlin Expo Module powered by Android `WallpaperManager` and AndroidX `WorkManager` (`DailyWallpaperWorker`).
  - Runs once every 24 hours at your chosen time even when the app is closed, and survives device restarts.
  - Supports **Home Screen**, **Lock Screen**, or **Both**.
  - Optional **Wi-Fi Only** downloads and automatic fresh museum fallback if your queue runs low.
- **Smart Phone Framing Modes**:
  - **Full Bleed (`cover`)** — crisp edge-to-edge center crop sized to exact device display metrics.
  - **Museum Matte (`matte`)** — uncropped painting framed inside an archival linen passe-partout border on a dark color-matched gallery backdrop.
  - **Ambient Blur (`blur`)** — uncropped wide painting floating over a softly blurred, dimmed backdrop of the artwork itself.
  - Optional subtle **Museum Placard Caption** (title, artist, year) rendered cleanly above the Android dock.
- **Interactive Wallpaper Studio**:
  - Live lock-screen clock overlay preview so you can check readability before applying.
  - Search across all three museums, browse curated movements (Iconic Masterpieces, Impressionism, Japanese Ukiyo-e, Old Masters, Landscapes, Portraits, Modern & Abstract), save favorites, view history, and download HD artworks to your Photos.

## Quick Start (Preview in Web or Expo Go)

```bash
cd ~/Projects/atelier-art-wallpapers
npm install

# Preview immediately in your browser:
npm run web

# Or launch Expo Dev Server and scan the QR code with Expo Go on your phone:
npm start
```

> **Note on Expo Go / Web Preview:** Expo Go does not bundle custom native Kotlin modules, so applying wallpapers and daily background scheduling run in **Preview Mode** there. To enable real Android `WallpaperManager` and daily `WorkManager` background updates, build the Android APK below.

## Build & Install the Native Android APK

### Option 1: Cloud Build with Expo EAS (No Android Studio Required)

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile preview
```

EAS will output a direct download link / QR code to install the APK onto your Android phone.

### Option 2: Local Android Build (Requires Android SDK + JDK 17)

```bash
npx expo prebuild --platform android
npx expo run:android
```

## Architecture & Agent Workflow

This repository follows the engineering workflow and deep-module structure from [`mattpocock/skills`](https://github.com/mattpocock/skills) (installed locally in `.agents/skills/`):

- **Deep Modules (`src/packages/`)**: Business logic is organized into four deep modules (`catalog`, `rotation`, `storage`, `wallpaper`) with small root entry points, private `lib/` internals, and co-located `tests/` — enforced by `dependency-cruiser` (`.dependency-cruiser.cjs`). See [`src/packages/README.md`](./src/packages/README.md).
- **Domain Language & ADRs**: Canonical vocabulary lives in [`GLOSSARY.md`](./GLOSSARY.md) and architectural trade-offs live in [`docs/adr/`](./docs/adr/).
- **Agent Configuration**: [`AGENTS.md`](./AGENTS.md) and [`docs/agents/`](./docs/agents/) configure GitHub Issues tracking, triage labels, and domain doc rules.

## Verification Commands

```bash
npm run check          # typecheck + dependency-cruiser boundary lint + unit tests
npm run typecheck
npm run lint:boundaries
npm test
npx expo export --platform web
```
