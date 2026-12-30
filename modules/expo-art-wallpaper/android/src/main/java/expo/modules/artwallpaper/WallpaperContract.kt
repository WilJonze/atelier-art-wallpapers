package expo.modules.artwallpaper

internal enum class FramingStyle(val wireValue: String) {
  COVER("cover"),
  MATTE("matte"),
  BLUR("blur");

  companion object {
    val DEFAULT = COVER

    fun fromWireValue(raw: String?): FramingStyle =
      values().firstOrNull { it.wireValue == raw } ?: DEFAULT
  }
}

internal enum class DisplayTarget(val wireValue: String) {
  BOTH("both"),
  HOME("home"),
  LOCK("lock");

  companion object {
    val DEFAULT = BOTH

    fun fromWireValue(raw: String?): DisplayTarget =
      values().firstOrNull { it.wireValue == raw } ?: DEFAULT
  }
}

internal object WallpaperContract {
  const val DEFAULT_COLLECTION = "masterpieces"
  const val FAVORITES_COLLECTION = "favorites"
  const val DEFAULT_FALLBACK_QUERY = "Van Gogh Monet Seurat Hokusai Hopper Cassatt Renoir"

  const val MATTE_BORDER_COLOR = "#EFEAE0"
  const val MATTE_DARKEN_RATIO = 0.72f
  const val MATTE_FALLBACK_BACKGROUND_COLOR = "#141418"
  const val DEFAULT_MATTE_SOURCE_COLOR = "#16161B"
  const val MATTE_DARK_BLEND_RED = 14f
  const val MATTE_DARK_BLEND_GREEN = 14f
  const val MATTE_DARK_BLEND_BLUE = 18f

  const val IMAGE_REQUEST_USER_AGENT =
    "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
  const val IMAGE_REQUEST_ACCEPT =
    "image/jpeg,image/png,image/webp,image/*,*/*;q=0.8"
}
