# Implement Android wallpaper rendering and daily scheduling in a local Kotlin Expo Module

Atelier applies wallpapers and runs **Daily Rotation** through a project-local Kotlin Expo Module (`modules/expo-art-wallpaper`) built directly on Android `WallpaperManager` and AndroidX `WorkManager`, rather than depending on third-party React Native wallpaper packages or JS background-fetch plugins. Existing npm wallpaper libraries are largely unmaintained or incompatible with Expo SDK 58 autolinking, and JS-only background tasks cannot reliably download, compose **Framing Styles**, and apply bitmaps while the app process is dead.

## Considered Options

- **Third-party npm wallpaper package + `expo-background-fetch`**: rejected because community wallpaper packages lag behind React Native's New Architecture and JS background execution is aggressively throttled on modern Android.
- **Pure Android Kotlin app (no React Native)**: rejected so the UI and **Wallpaper Studio** remain cross-platform in TypeScript/Expo and can be previewed in Web or Expo Go immediately.

## Consequences

- Running in Expo Go or Web activates Preview Mode (the JS seam degrades cleanly when the native module is absent).
- Native wallpaper application and background **Daily Rotation** require an Android Development Build or APK (`eas build` or `npx expo run:android`).
- Native `DailyWallpaperWorker` owns its own lightweight AIC fallback fetch so **Daily Rotation** keeps working even if the user hasn't opened the app for weeks.
