<div align="center">

# Atelier

### Daily Fine Art Wallpapers

*Turn your phone into a living art museum. Every morning, Atelier refreshes your Home and Lock screen with an ultra-high-resolution, public-domain masterpiece from the world's great museums — framed specifically for your display.*

<p>
  <img src="https://img.shields.io/badge/React%20Native-Expo-141419?style=for-the-badge&logo=expo&logoColor=D4AF6A&labelColor=0B0B0E" alt="React Native + Expo" />
  <img src="https://img.shields.io/badge/Android-Kotlin%20Native-141419?style=for-the-badge&logo=kotlin&logoColor=D4AF6A&labelColor=0B0B0E" alt="Android Kotlin Native" />
  <img src="https://img.shields.io/badge/Archives-AIC%20%C2%B7%20CMA%20%C2%B7%20The%20Met-141419?style=for-the-badge&color=D4AF6A&labelColor=0B0B0E" alt="Open Access Museums" />
  <img src="https://img.shields.io/badge/Artwork-CC0%20Public%20Domain-141419?style=for-the-badge&labelColor=0B0B0E" alt="CC0 Public Domain" />
</p>

<p>
  <a href="#inside-the-app">Inside the App</a> &nbsp;·&nbsp;
  <a href="#three-ways-to-frame-every-painting">Framing Styles</a> &nbsp;·&nbsp;
  <a href="#potential-wallpapers">Potential Wallpapers</a> &nbsp;·&nbsp;
  <a href="#curated-archives--features">Museums &amp; Features</a> &nbsp;·&nbsp;
  <a href="#quick-start-preview-in-web-or-expo-go">Quick Start</a> &nbsp;·&nbsp;
  <a href="#architecture--agent-workflow">Architecture</a>
</p>

</div>

---

## Inside the App

Atelier pairs a quiet, dark-gallery interface (`#0B0B0E` obsidian, `#D4AF6A` gilded gold, `#F4EFE6` archival cream) with live lock-screen previews so the art always stays center stage.

<table>
  <tr>
    <td align="center" width="25%">
      <img src="./docs/screenshots/app-today.png" alt="Atelier Today Screen" width="210" />
    </td>
    <td align="center" width="25%">
      <img src="./docs/screenshots/app-explore.png" alt="Atelier Explore Museums Screen" width="210" />
    </td>
    <td align="center" width="25%">
      <img src="./docs/screenshots/app-studio.png" alt="Atelier Wallpaper Studio" width="210" />
    </td>
    <td align="center" width="25%">
      <img src="./docs/screenshots/app-schedule.png" alt="Atelier Daily Rotation Schedule" width="210" />
    </td>
  </tr>
  <tr>
    <td align="center">
      <strong>Today</strong><br />
      <sub>Live masterpiece with lock-screen clock preview, instant framing pills, shuffle, and one-tap apply.</sub>
    </td>
    <td align="center">
      <strong>Explore Museums</strong><br />
      <sub>Browse curated movements or search across three open-access museum archives in HD.</sub>
    </td>
    <td align="center">
      <strong>Wallpaper Studio</strong><br />
      <sub>Preview framing styles, toggle the museum placard, pick Home/Lock target, or save HD.</sub>
    </td>
    <td align="center">
      <strong>Daily Rotation</strong><br />
      <sub>Wake up to a fresh painting every 24 hours at your chosen time — even when the app is closed.</sub>
    </td>
  </tr>
</table>

---

## Three Ways to Frame Every Painting

Wide canvases shouldn't lose half their composition on a tall phone display. Atelier renders every wallpaper natively to your device's exact screen dimensions in three gallery-inspired modes — shown below on J. M. W. Turner's *The Burning of the Houses of Lords and Commons* (1835):

<table>
  <tr>
    <td align="center" width="33.3%">
      <img src="./docs/screenshots/framing-cover.png" alt="Fill Framing Style" width="220" />
    </td>
    <td align="center" width="33.3%">
      <img src="./docs/screenshots/framing-matte.png" alt="Museum Matte Framing Mode" width="220" />
    </td>
    <td align="center" width="33.3%">
      <img src="./docs/screenshots/framing-blur.png" alt="Ambient Blur Framing Mode" width="220" />
    </td>
  </tr>
  <tr>
    <td align="center">
      <strong>Fill (<code>cover</code>)</strong><br />
      <sub>Crisp edge-to-edge center crop tailored to your exact display metrics.</sub>
    </td>
    <td align="center">
      <strong>Museum Matte (<code>matte</code>)</strong><br />
      <sub>Uncropped painting set inside an archival linen passe-partout on a color-matched dark gallery backdrop.</sub>
    </td>
    <td align="center">
      <strong>Ambient Blur (<code>blur</code>)</strong><br />
      <sub>Full uncropped canvas floating over a softly blurred, dimmed backdrop of the painting itself.</sub>
    </td>
  </tr>
</table>

> **Optional Museum Placard:** Toggle the subtle gallery caption at the bottom of any wallpaper to display the artwork's **title, artist, and year** cleanly above your dock.

---

## Potential Wallpapers

From Japanese woodblock prints to luminous Impressionism and dramatic Baroque chiaroscuro, every artwork in Atelier is sourced from official public-domain museum archives — free, legal, and print-resolution.

<table>
  <tr>
    <td align="center" width="25%">
      <img src="./docs/screenshots/wallpaper-great-wave.png" alt="Under the Wave off Kanagawa wallpaper preview" width="200" />
    </td>
    <td align="center" width="25%">
      <img src="./docs/screenshots/wallpaper-water-lilies.png" alt="Water Lilies (Agapanthus) wallpaper preview" width="200" />
    </td>
    <td align="center" width="25%">
      <img src="./docs/screenshots/wallpaper-antibes.png" alt="Gardener's House at Antibes wallpaper preview" width="200" />
    </td>
    <td align="center" width="25%">
      <img src="./docs/screenshots/wallpaper-caravaggio.png" alt="The Crucifixion of Saint Andrew wallpaper preview" width="200" />
    </td>
  </tr>
  <tr>
    <td align="center">
      <strong>Under the Wave off Kanagawa</strong><br />
      <sub>Katsushika Hokusai · c. 1830–32</sub><br />
      <sub><em>Ukiyo-e · The Met · Matte</em></sub>
    </td>
    <td align="center">
      <strong>Water Lilies (Agapanthus)</strong><br />
      <sub>Claude Monet · c. 1915–26</sub><br />
      <sub><em>Impressionism · Cleveland · Blur</em></sub>
    </td>
    <td align="center">
      <strong>Gardener's House at Antibes</strong><br />
      <sub>Claude Monet · 1888</sub><br />
      <sub><em>Impressionism · Cleveland · Fill</em></sub>
    </td>
    <td align="center">
      <strong>The Crucifixion of Saint Andrew</strong><br />
      <sub>Caravaggio · 1606–7</sub><br />
      <sub><em>Baroque · Cleveland · Fill</em></sub>
    </td>
  </tr>
</table>

---

## Curated Archives & Features

### Open-Access Museum Sources *(Zero API keys required)*

| Museum Archive | Collection Strength | License |
| :--- | :--- | :--- |
| **Art Institute of Chicago** | IIIF ultra-high-resolution European, American & Asian masterworks | Public Domain / CC0 |
| **Cleveland Museum of Art** | Print-resolution Open Access scans across paintings & prints | CC0 Open Access |
| **The Metropolitan Museum of Art** | Curated Open Access highlights spanning 5,000 years of art | CC0 Open Access |

### Highlights
- **Curated Art Movements:** Browse *Iconic Masterpieces*, *Impressionism*, *Japanese Ukiyo-e*, *Old Masters*, *Landscapes*, *Portraits*, and *Modern & Abstract* — or search across all three museums at once.
- **Automatic Daily Refresh (Native Android):** Custom Kotlin Expo Module (`modules/expo-art-wallpaper`) powered by Android `WallpaperManager` and AndroidX `WorkManager` (`DailyWallpaperWorker`). Refreshes once every 24 hours at your chosen time, survives device restarts, supports **Home Screen**, **Lock Screen**, or **Both**, and includes optional **Wi-Fi Only** downloads with automatic museum fallback if your queue runs low.
- **Interactive Wallpaper Studio:** Toggle a live lock-screen clock overlay to check readability before applying, compare framing styles in real time, save favorites, revisit your wallpaper history, and download HD artworks straight to your Photos.

---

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

# Fast x86_64 release APK with R8 minification enabled for local emulator verification:
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=x86_64
```

## Architecture & Agent Workflow

This repository follows the engineering workflow and deep-module structure from [`mattpocock/skills`](https://github.com/mattpocock/skills) (installed locally in `.agents/skills/`):

- **Deep Modules (`src/packages/`)**: Business logic is organized into three deep modules (`catalog`, `rotation`, `wallpaper`) with small root entry points, private `lib/` internals, and co-located `tests/` — enforced by `dependency-cruiser` (`.dependency-cruiser.cjs`). See [`src/packages/README.md`](./src/packages/README.md).
- **Domain Language & ADRs**: Canonical vocabulary lives in [`GLOSSARY.md`](./GLOSSARY.md) and architectural trade-offs live in [`docs/adr/`](./docs/adr/).
- **Agent Configuration**: [`AGENTS.md`](./AGENTS.md) and [`docs/agents/`](./docs/agents/) configure GitHub Issues tracking, triage labels, and domain doc rules.

## Verification Commands

```bash
npm run check            # typecheck + boundary lint + deprecated/UI lint + native peer check + unit tests
npm run typecheck
npm run lint:boundaries
npm run lint:deprecated
npm run lint:native-peers
npm test
npx expo export --platform web
npx expo export --platform android
```
