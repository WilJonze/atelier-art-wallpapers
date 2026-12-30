# Keep Room/WorkManager generated database constructors under AGP 9 / R8 full mode
-keep class * extends androidx.room.RoomDatabase {
  <init>();
}
-keep class androidx.work.impl.WorkDatabase_Impl {
  <init>();
}

# Keep WorkManager workers instantiated via reflection
-keep class * extends androidx.work.ListenableWorker {
  public <init>(android.content.Context, androidx.work.WorkerParameters);
}

# Keep Atelier native Expo module and daily wallpaper worker
-keep class expo.modules.artwallpaper.ExpoArtWallpaperModule { *; }
-keep class expo.modules.artwallpaper.DailyWallpaperWorker { *; }
