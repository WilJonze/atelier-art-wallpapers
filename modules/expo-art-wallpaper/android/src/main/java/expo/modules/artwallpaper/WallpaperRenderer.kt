package expo.modules.artwallpaper

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.view.WindowManager
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

internal data class WallpaperRenderRequest(
  val imageUrl: String,
  val framing: FramingStyle = FramingStyle.DEFAULT,
  val showCaption: Boolean = false,
  val title: String = "",
  val artist: String = "",
  val date: String = "",
  val matteColor: String = WallpaperContract.DEFAULT_MATTE_SOURCE_COLOR
)

internal object WallpaperRenderer {

  fun getTargetDimensions(context: Context): Pair<Int, Int> {
    val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
    if (wm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val bounds = wm.currentWindowMetrics.bounds
      val w = max(bounds.width(), 720)
      val h = max(bounds.height(), 1280)
      return Pair(min(w, 1600), min(h, 3200))
    }

    val metrics = context.resources.displayMetrics
    val w = max(metrics.widthPixels, 1080)
    val h = max(metrics.heightPixels, 2340)
    return Pair(min(w, 1600), min(h, 3200))
  }

  fun renderWallpaper(context: Context, request: WallpaperRenderRequest): Bitmap {
    val (targetW, targetH) = getTargetDimensions(context)
    val bytes = loadImageBytes(request.imageUrl)
    val source = decodeSampledBitmap(bytes, targetW, targetH)
      ?: throw IllegalStateException("Unable to decode artwork image.")

    try {
      val output = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(output)

      when (request.framing) {
        FramingStyle.MATTE -> drawMatteComposition(canvas, source, targetW, targetH, request.matteColor)
        FramingStyle.BLUR -> drawBlurComposition(canvas, source, targetW, targetH)
        FramingStyle.COVER -> drawCoverComposition(canvas, source, targetW, targetH)
      }

      if (request.showCaption && request.title.isNotBlank()) {
        drawMuseumCaption(canvas, targetW, targetH, request.title, request.artist, request.date)
      }

      return output
    } finally {
      if (!source.isRecycled) {
        source.recycle()
      }
    }
  }

  private fun loadImageBytes(sourceUri: String): ByteArray {
    if (sourceUri.startsWith("file://")) {
      val path = sourceUri.removePrefix("file://")
      return File(path).readBytes()
    }
    if (sourceUri.startsWith("/")) {
      return File(sourceUri).readBytes()
    }

    var currentUrl = sourceUri
    var redirects = 0
    while (redirects < 5) {
      val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15_000
        readTimeout = 25_000
        instanceFollowRedirects = false
        setRequestProperty("User-Agent", WallpaperContract.IMAGE_REQUEST_USER_AGENT)
        setRequestProperty("Accept", WallpaperContract.IMAGE_REQUEST_ACCEPT)
      }
      try {
        val code = conn.responseCode
        if (code in 300..399) {
          val nextLocation = conn.getHeaderField("Location")?.trim()?.takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("Redirect missing Location header")
          val resolved = URL(conn.url, nextLocation)
          if (resolved.protocol != "http" && resolved.protocol != "https") {
            throw IllegalStateException("Unsupported redirect protocol: ${resolved.protocol}")
          }
          currentUrl = resolved.toString()
          redirects++
          continue
        }
        if (code !in 200..299) {
          throw IllegalStateException("Artwork download failed with HTTP $code")
        }
        return readStreamToBytes(conn.inputStream)
      } finally {
        conn.disconnect()
      }
    }
    throw IllegalStateException("Too many redirects while downloading artwork")
  }

  private fun readStreamToBytes(stream: InputStream): ByteArray {
    val out = ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    stream.use { input ->
      while (true) {
        val read = input.read(buffer)
        if (read == -1) break
        out.write(buffer, 0, read)
      }
    }
    return out.toByteArray()
  }

  private fun decodeSampledBitmap(bytes: ByteArray, reqW: Int, reqH: Int): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

    var sampleSize = 1
    val maxTarget = max(reqW, reqH)
    while ((bounds.outWidth / (sampleSize * 2)) >= maxTarget &&
      (bounds.outHeight / (sampleSize * 2)) >= maxTarget
    ) {
      sampleSize *= 2
    }

    val opts = BitmapFactory.Options().apply {
      inSampleSize = sampleSize
      inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
  }

  private fun drawCoverComposition(canvas: Canvas, src: Bitmap, targetW: Int, targetH: Int) {
    val scale = max(targetW.toFloat() / src.width, targetH.toFloat() / src.height)
    val drawW = src.width * scale
    val drawH = src.height * scale
    val left = (targetW - drawW) / 2f
    val top = (targetH - drawH) / 2f
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    canvas.drawBitmap(src, null, RectF(left, top, left + drawW, top + drawH), paint)
  }

  private fun drawMatteComposition(
    canvas: Canvas,
    src: Bitmap,
    targetW: Int,
    targetH: Int,
    matteHex: String
  ) {
    val baseColor = try {
      blendDark(Color.parseColor(matteHex), WallpaperContract.MATTE_DARKEN_RATIO)
    } catch (_: Exception) {
      Color.parseColor(WallpaperContract.MATTE_FALLBACK_BACKGROUND_COLOR)
    }
    canvas.drawColor(baseColor)

    val marginX = targetW * 0.09f
    val topReserve = targetH * 0.22f
    val bottomReserve = targetH * 0.14f
    val availW = targetW - marginX * 2f
    val availH = targetH - topReserve - bottomReserve

    val scale = min(availW / src.width, availH / src.height)
    val artW = src.width * scale
    val artH = src.height * scale
    val artLeft = (targetW - artW) / 2f
    val artTop = topReserve + (availH - artH) / 2f

    // Subtle archival gallery mat frame
    val matPad = targetW * 0.028f
    val outerRect = RectF(
      artLeft - matPad,
      artTop - matPad,
      artLeft + artW + matPad,
      artTop + artH + matPad
    )

    val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(120, 0, 0, 0)
    }
    val shadowRect = RectF(outerRect).apply { offset(0f, targetW * 0.015f) }
    canvas.drawRoundRect(shadowRect, 8f, 8f, shadowPaint)

    val matPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor(WallpaperContract.MATTE_BORDER_COLOR)
    }
    canvas.drawRoundRect(outerRect, 6f, 6f, matPaint)

    val bitmapPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    canvas.drawBitmap(src, null, RectF(artLeft, artTop, artLeft + artW, artTop + artH), bitmapPaint)
  }

  private fun drawBlurComposition(canvas: Canvas, src: Bitmap, targetW: Int, targetH: Int) {
    // Downscale and apply fast box blur for an ambient museum backdrop
    val smallW = 72
    val smallH = max(72, (72f * targetH / targetW).roundToInt())
    val bgSmall = Bitmap.createBitmap(smallW, smallH, Bitmap.Config.ARGB_8888)
    val bgCanvas = Canvas(bgSmall)
    drawCoverComposition(bgCanvas, src, smallW, smallH)
    fastBoxBlur(bgSmall, radius = 6)

    val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    canvas.drawBitmap(bgSmall, null, RectF(0f, 0f, targetW.toFloat(), targetH.toFloat()), bgPaint)
    bgSmall.recycle()

    // Soft dark scrim so the uncropped painting pops cleanly
    canvas.drawColor(Color.argb(105, 10, 10, 14))

    val marginX = targetW * 0.06f
    val topReserve = targetH * 0.19f
    val bottomReserve = targetH * 0.14f
    val availW = targetW - marginX * 2f
    val availH = targetH - topReserve - bottomReserve

    val scale = min(availW / src.width, availH / src.height)
    val artW = src.width * scale
    val artH = src.height * scale
    val artLeft = (targetW - artW) / 2f
    val artTop = topReserve + (availH - artH) / 2f

    val shadowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(115, 0, 0, 0)
    }
    canvas.drawRect(
      artLeft - 4f,
      artTop + 10f,
      artLeft + artW + 4f,
      artTop + artH + 14f,
      shadowPaint
    )

    val artPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    canvas.drawBitmap(src, null, RectF(artLeft, artTop, artLeft + artW, artTop + artH), artPaint)
  }

  private fun drawMuseumCaption(
    canvas: Canvas,
    targetW: Int,
    targetH: Int,
    title: String,
    artist: String,
    date: String
  ) {
    val gradientHeight = targetH * 0.22f
    val scrimPaint = Paint().apply {
      shader = LinearGradient(
        0f,
        targetH - gradientHeight,
        0f,
        targetH.toFloat(),
        Color.TRANSPARENT,
        Color.argb(190, 8, 8, 12),
        Shader.TileMode.CLAMP
      )
    }
    canvas.drawRect(0f, targetH - gradientHeight, targetW.toFloat(), targetH.toFloat(), scrimPaint)

    val padX = targetW * 0.07f
    val baseY = targetH * 0.90f

    val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#F4EFE6")
      textSize = targetW * 0.036f
      typeface = Typeface.create(Typeface.SERIF, Typeface.BOLD)
      setShadowLayer(6f, 0f, 2f, Color.argb(180, 0, 0, 0))
    }

    val subPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.parseColor("#D4AF6A")
      textSize = targetW * 0.027f
      typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
      setShadowLayer(4f, 0f, 1f, Color.argb(180, 0, 0, 0))
    }

    val trimmedTitle = if (title.length > 44) title.take(43) + "…" else title
    val subtitle = listOf(artist, date).filter { it.isNotBlank() }.joinToString(" · ")
    val trimmedSub = if (subtitle.length > 56) subtitle.take(55) + "…" else subtitle

    canvas.drawText(trimmedTitle, padX, baseY, titlePaint)
    if (trimmedSub.isNotBlank()) {
      canvas.drawText(trimmedSub, padX, baseY + targetW * 0.042f, subPaint)
    }
  }

  private fun blendDark(color: Int, factor: Float): Int {
    val r = (Color.red(color) * (1f - factor) + WallpaperContract.MATTE_DARK_BLEND_RED * factor)
      .roundToInt()
      .coerceIn(0, 255)
    val g = (Color.green(color) * (1f - factor) + WallpaperContract.MATTE_DARK_BLEND_GREEN * factor)
      .roundToInt()
      .coerceIn(0, 255)
    val b = (Color.blue(color) * (1f - factor) + WallpaperContract.MATTE_DARK_BLEND_BLUE * factor)
      .roundToInt()
      .coerceIn(0, 255)
    return Color.rgb(r, g, b)
  }

  private fun fastBoxBlur(bitmap: Bitmap, radius: Int) {
    val w = bitmap.width
    val h = bitmap.height
    val pixels = IntArray(w * h)
    val temp = IntArray(w * h)
    bitmap.getPixels(pixels, 0, w, 0, 0, w, h)

    repeat(2) {
      // Horizontal pass
      for (y in 0 until h) {
        val rowOffset = y * w
        for (x in 0 until w) {
          var r = 0
          var g = 0
          var b = 0
          var count = 0
          for (dx in -radius..radius) {
            val sx = (x + dx).coerceIn(0, w - 1)
            val c = pixels[rowOffset + sx]
            r += Color.red(c)
            g += Color.green(c)
            b += Color.blue(c)
            count++
          }
          temp[rowOffset + x] = Color.rgb(r / count, g / count, b / count)
        }
      }
      // Vertical pass
      for (x in 0 until w) {
        for (y in 0 until h) {
          var r = 0
          var g = 0
          var b = 0
          var count = 0
          for (dy in -radius..radius) {
            val sy = (y + dy).coerceIn(0, h - 1)
            val c = temp[sy * w + x]
            r += Color.red(c)
            g += Color.green(c)
            b += Color.blue(c)
            count++
          }
          pixels[y * w + x] = Color.rgb(r / count, g / count, b / count)
        }
      }
    }

    bitmap.setPixels(pixels, 0, w, 0, 0, w, h)
  }
}
