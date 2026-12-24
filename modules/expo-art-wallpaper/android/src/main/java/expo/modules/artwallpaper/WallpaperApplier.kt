package expo.modules.artwallpaper

import android.app.WallpaperManager
import android.content.Context
import android.graphics.Bitmap
import android.os.Build

internal object WallpaperApplier {

  fun applyBitmap(context: Context, bitmap: Bitmap, target: String) {
    val manager = WallpaperManager.getInstance(context.applicationContext)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      val flags = when (DisplayTarget.fromWireValue(target)) {
        DisplayTarget.HOME -> WallpaperManager.FLAG_SYSTEM
        DisplayTarget.LOCK -> WallpaperManager.FLAG_LOCK
        DisplayTarget.BOTH -> WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK
      }
      manager.setBitmap(bitmap, null, true, flags)
    } else {
      manager.setBitmap(bitmap)
    }
  }
}
