package expo.modules.artwallpaper

import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

class ExpoArtWallpaperModule : Module() {

  override fun definition() = ModuleDefinition {
    Name("ExpoArtWallpaper")

    Function("isNativeWallpaperSupported") {
      true
    }

    AsyncFunction("applyWallpaperAsync") Coroutine { options: Map<String, Any?> ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable.")

      val imageUrl = (options["imageUrl"] as? String)?.takeIf { it.isNotBlank() }
        ?: throw IllegalArgumentException("imageUrl is required.")
      val target = DisplayTarget.fromWireValue(options["target"] as? String)
      val framing = FramingStyle.fromWireValue(options["framing"] as? String)
      val showCaption = (options["showCaption"] as? Boolean) ?: false
      val title = (options["title"] as? String) ?: ""
      val artist = (options["artist"] as? String) ?: ""
      val date = (options["date"] as? String) ?: ""
      val matteColor =
        (options["matteColor"] as? String)?.takeIf { it.isNotBlank() }
          ?: WallpaperContract.DEFAULT_MATTE_SOURCE_COLOR
      val artworkId = (options["artworkId"] as? String) ?: ""

      withContext(Dispatchers.IO) {
        val bitmap = WallpaperRenderer.renderWallpaper(
          context = context,
          request = WallpaperRenderRequest(
            imageUrl = imageUrl,
            framing = framing,
            showCaption = showCaption,
            title = title,
            artist = artist,
            date = date,
            matteColor = matteColor
          )
        )
        val width = bitmap.width
        val height = bitmap.height
        try {
          WallpaperApplier.applyBitmap(context, bitmap, target)
        } finally {
          if (!bitmap.isRecycled) {
            bitmap.recycle()
          }
        }

        val appliedAt = DailyWallpaperWorker.nowIso()
        if (artworkId.isNotBlank()) {
          WallpaperPrefs(context).recordAppliedArtwork(artworkId, title, appliedAt)
        }

        mapOf(
          "success" to true,
          "width" to width,
          "height" to height,
          "appliedAt" to appliedAt
        )
      }
    }

    AsyncFunction("syncArtworkQueueAsync") Coroutine { artworksJson: String ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable.")
      withContext(Dispatchers.IO) {
        WallpaperPrefs(context).saveArtworkQueueJson(artworksJson)
      }
      true
    }

    AsyncFunction("scheduleDailyRotationAsync") Coroutine { configMap: Map<String, Any?> ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable.")

      val enabled = (configMap["enabled"] as? Boolean) ?: true
      val hour = ((configMap["hour"] as? Number)?.toInt() ?: 7).coerceIn(0, 23)
      val minute = ((configMap["minute"] as? Number)?.toInt() ?: 0).coerceIn(0, 59)
      val target = DisplayTarget.fromWireValue(configMap["target"] as? String)
      val framing = FramingStyle.fromWireValue(configMap["framing"] as? String)
      val showCaption = (configMap["showCaption"] as? Boolean) ?: false
      val collection =
        (configMap["collection"] as? String)?.trim()?.takeIf { it.isNotBlank() }
          ?: WallpaperContract.DEFAULT_COLLECTION
      val fallbackQuery =
        if (collection == WallpaperContract.FAVORITES_COLLECTION) {
          ""
        } else {
          (configMap["fallbackQuery"] as? String)?.trim()?.takeIf { it.isNotBlank() }
            ?: WallpaperContract.DEFAULT_FALLBACK_QUERY
        }
      val wifiOnly = (configMap["wifiOnly"] as? Boolean) ?: false

      val config = StoredScheduleConfig(
        enabled = enabled,
        hour = hour,
        minute = minute,
        target = target,
        framing = framing,
        showCaption = showCaption,
        collection = collection,
        fallbackQuery = fallbackQuery,
        wifiOnly = wifiOnly
      )

      withContext(Dispatchers.IO) {
        val prefs = WallpaperPrefs(context)
        prefs.saveScheduleConfig(config)

        val workManager = WorkManager.getInstance(context)
        if (!enabled) {
          workManager.cancelUniqueWork(DailyWallpaperWorker.WORK_NAME)
        } else {
          val initialDelayMs = computeInitialDelayMillis(hour, minute)
          val constraints = Constraints.Builder()
            .setRequiredNetworkType(
              if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED
            )
            .build()

          val request = PeriodicWorkRequestBuilder<DailyWallpaperWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(initialDelayMs, TimeUnit.MILLISECONDS)
            .setConstraints(constraints)
            .build()

          workManager.enqueueUniquePeriodicWork(
            DailyWallpaperWorker.WORK_NAME,
            ExistingPeriodicWorkPolicy.UPDATE,
            request
          )
        }

        buildStatusMap(prefs)
      }
    }

    AsyncFunction("getScheduleStatusAsync").Coroutine<Map<String, Any?>> { ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable.")
      withContext(Dispatchers.IO) {
        buildStatusMap(WallpaperPrefs(context))
      }
    }

    AsyncFunction("runDailyRotationNowAsync").Coroutine<Map<String, Any?>> { ->
      val context = appContext.reactContext
        ?: throw IllegalStateException("Android application context is unavailable.")
      withContext(Dispatchers.IO) {
        val prefs = WallpaperPrefs(context)
        val config = prefs.getScheduleConfig()
        val applied = DailyWallpaperWorker.executeRotation(context, prefs, config)
          ?: throw IllegalStateException("Could not find an artwork to apply.")

        mapOf(
          "success" to true,
          "artworkId" to applied.id,
          "title" to applied.title,
          "artist" to applied.artist,
          "appliedAt" to (prefs.getLastRunAt() ?: DailyWallpaperWorker.nowIso())
        )
      }
    }
  }

  private fun computeInitialDelayMillis(hour: Int, minute: Int): Long {
    val now = Calendar.getInstance()
    val next = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, hour)
      set(Calendar.MINUTE, minute)
      set(Calendar.SECOND, 0)
      set(Calendar.MILLISECOND, 0)
      if (!after(now)) {
        add(Calendar.DAY_OF_YEAR, 1)
      }
    }
    return (next.timeInMillis - now.timeInMillis).coerceAtLeast(1_000L)
  }

  private fun computeNextRunIso(hour: Int, minute: Int): String {
    val delay = computeInitialDelayMillis(hour, minute)
    val nextDate = Date(System.currentTimeMillis() + delay)
    val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
    fmt.timeZone = TimeZone.getTimeZone("UTC")
    return fmt.format(nextDate)
  }

  private fun buildStatusMap(prefs: WallpaperPrefs): Map<String, Any?> {
    val cfg = prefs.getScheduleConfig()
    return mapOf(
      "enabled" to cfg.enabled,
      "nativeSupported" to true,
      "nextRunAt" to if (cfg.enabled) computeNextRunIso(cfg.hour, cfg.minute) else null,
      "lastRunAt" to prefs.getLastRunAt(),
      "lastArtworkId" to prefs.getLastArtworkId(),
      "lastArtworkTitle" to prefs.getLastArtworkTitle(),
      "lastError" to prefs.getLastError()
    )
  }
}
