package expo.modules.artwallpaper

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class DailyWallpaperWorker(
  appContext: Context,
  workerParams: WorkerParameters
) : CoroutineWorker(appContext, workerParams) {

  override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
    val prefs = WallpaperPrefs(applicationContext)
    val config = prefs.getScheduleConfig()

    try {
      val applied = executeRotation(applicationContext, prefs, config)
      if (applied != null) {
        Result.success()
      } else {
        prefs.recordError("No eligible museum artworks found for daily rotation.")
        Result.retry()
      }
    } catch (e: Exception) {
      prefs.recordError(e.message ?: "Unexpected error during daily wallpaper update.")
      if (runAttemptCount < 3) Result.retry() else Result.failure()
    }
  }

  companion object {
    const val WORK_NAME = "atelier_daily_wallpaper"

    fun nowIso(): String {
      val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
      fmt.timeZone = TimeZone.getTimeZone("UTC")
      return fmt.format(Date())
    }

    internal fun executeRotation(
      context: Context,
      prefs: WallpaperPrefs,
      config: StoredScheduleConfig
    ): QueuedArtwork? {
      val recent = prefs.getRecentIds().toSet()
      val queued = prefs.getArtworkQueue()

      var candidate = queued.firstOrNull { it.id !in recent }

      // If queue is empty or all items were recently shown, fetch fresh public-domain art from AIC
      if (candidate == null && config.collection != "favorites") {
        val fetched = fetchFreshFromAic(config.collection)
        candidate = fetched.firstOrNull { it.id !in recent } ?: fetched.firstOrNull()
      }

      if (candidate == null) {
        candidate = queued.firstOrNull()
      }

      if (candidate == null) {
        return null
      }

      val bitmap = WallpaperRenderer.renderWallpaper(
        context = context,
        request = WallpaperRenderRequest(
          imageUrl = candidate.imageUrl,
          framing = config.framing,
          showCaption = config.showCaption,
          title = candidate.title,
          artist = candidate.artist,
          date = candidate.date,
          matteColor = candidate.dominantColor
        )
      )

      try {
        WallpaperApplier.applyBitmap(context, bitmap, config.target)
      } finally {
        if (!bitmap.isRecycled) {
          bitmap.recycle()
        }
      }

      prefs.recordAppliedArtwork(candidate.id, candidate.title, nowIso())
      return candidate
    }

    private fun collectionToQuery(collection: String): String = when (collection) {
      "impressionism" -> "Impressionism Monet Renoir Degas"
      "ukiyoe" -> "Hokusai Hiroshige woodblock print"
      "renaissance" -> "Renaissance Baroque Rembrandt"
      "landscapes" -> "landscape painting mountains seascape"
      "portraits" -> "portrait painting oil canvas"
      "modern" -> "Kandinsky Cezanne Gauguin Klimt"
      else -> "Van Gogh Monet Seurat Hokusai Hopper"
    }

    private fun fetchFreshFromAic(collection: String): List<QueuedArtwork> {
      val query = URLEncoder.encode(collectionToQuery(collection), "UTF-8")
      val page = ((System.currentTimeMillis() / 86_400_000L) % 4L).toInt() + 1
      val urlStr =
        "https://api.artic.edu/api/v1/artworks/search?q=$query" +
          "&query%5Bterm%5D%5Bis_public_domain%5D=true" +
          "&fields=id,title,artist_title,date_display,image_id" +
          "&limit=15&page=$page"

      val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15_000
        readTimeout = 20_000
        setRequestProperty("Accept", "application/json")
        setRequestProperty("AIC-User-Agent", "AtelierArtWallpapers/1.0 (Android-Worker)")
      }

      return try {
        if (conn.responseCode !in 200..299) return emptyList()
        val body = conn.inputStream.bufferedReader().use { it.readText() }
        val root = JSONObject(body)
        val iiifBase = root.optJSONObject("config")
          ?.optString("iiif_url", "https://www.artic.edu/iiif/2")
          ?: "https://www.artic.edu/iiif/2"
        val data = root.optJSONArray("data") ?: return emptyList()

        buildList {
          for (i in 0 until data.length()) {
            val item = data.optJSONObject(i) ?: continue
            val imageId = item.optString("image_id", "")
            if (imageId.isBlank() || imageId == "null") continue
            val id = "aic-${item.optInt("id", i)}"
            add(
              QueuedArtwork(
                id = id,
                title = item.optString("title", "Untitled"),
                artist = item.optString("artist_title", "Unknown Artist").ifBlank { "Unknown Artist" },
                date = item.optString("date_display", ""),
                imageUrl = "$iiifBase/$imageId/full/1686,/0/default.jpg",
                dominantColor = "#18181D"
              )
            )
          }
        }
      } catch (_: Exception) {
        emptyList()
      } finally {
        conn.disconnect()
      }
    }
  }
}
