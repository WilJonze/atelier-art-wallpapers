package expo.modules.artwallpaper

import android.app.WallpaperManager
import android.content.Context
import android.graphics.Bitmap
import android.os.Build

internal object WallpaperApplier {

  fun applyBitmap(context: Context, bitmap: Bitmap, target: String) {
    val manager = WallpaperManager.getInstance(context.applicationContext)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      val flags = when (target) {
        "home" -> WallpaperManager.FLAG_SYSTEM
        "lock" -> WallpaperManager.FLAG_LOCK
        else -> WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK
      }
      manager.setBitmap(bitmap, null, true, flags)
    } else {
      manager.setBitmap(bitmap)
    }
  }
}
