package expo.modules.artwallpaper

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

internal data class QueuedArtwork(
  val id: String,
  val title: String,
  val artist: String,
  val date: String,
  val imageUrl: String,
  val dominantColor: String
)

internal data class StoredScheduleConfig(
  val enabled: Boolean,
  val hour: Int,
  val minute: Int,
  val target: DisplayTarget,
  val framing: FramingStyle,
  val showCaption: Boolean,
  val collection: String,
  val fallbackQuery: String,
  val wifiOnly: Boolean
)

internal class WallpaperPrefs(context: Context) {
  private val prefs: SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

  fun saveScheduleConfig(config: StoredScheduleConfig) {
    prefs.edit()
      .putBoolean(KEY_ENABLED, config.enabled)
      .putInt(KEY_HOUR, config.hour)
      .putInt(KEY_MINUTE, config.minute)
      .putString(KEY_TARGET, config.target.wireValue)
      .putString(KEY_FRAMING, config.framing.wireValue)
      .putBoolean(KEY_SHOW_CAPTION, config.showCaption)
      .putString(KEY_COLLECTION, config.collection)
      .putString(KEY_FALLBACK_QUERY, config.fallbackQuery)
      .putBoolean(KEY_WIFI_ONLY, config.wifiOnly)
      .apply()
  }

  fun getScheduleConfig(): StoredScheduleConfig {
    val collection =
      prefs.getString(KEY_COLLECTION, WallpaperContract.DEFAULT_COLLECTION)
        ?.trim()
        ?.takeIf { it.isNotBlank() }
        ?: WallpaperContract.DEFAULT_COLLECTION
    val fallbackQuery =
      if (collection == WallpaperContract.FAVORITES_COLLECTION) {
        ""
      } else {
        prefs.getString(KEY_FALLBACK_QUERY, null)
          ?.trim()
          ?.takeIf { it.isNotBlank() }
          ?: WallpaperContract.DEFAULT_FALLBACK_QUERY
      }

    return StoredScheduleConfig(
      enabled = prefs.getBoolean(KEY_ENABLED, false),
      hour = prefs.getInt(KEY_HOUR, 7),
      minute = prefs.getInt(KEY_MINUTE, 0),
      target = DisplayTarget.fromWireValue(
        prefs.getString(KEY_TARGET, DisplayTarget.DEFAULT.wireValue)
      ),
      framing = FramingStyle.fromWireValue(
        prefs.getString(KEY_FRAMING, FramingStyle.DEFAULT.wireValue)
      ),
      showCaption = prefs.getBoolean(KEY_SHOW_CAPTION, false),
      collection = collection,
      fallbackQuery = fallbackQuery,
      wifiOnly = prefs.getBoolean(KEY_WIFI_ONLY, false)
    )
  }

  fun saveArtworkQueueJson(json: String) {
    prefs.edit().putString(KEY_QUEUE_JSON, json).apply()
  }

  fun getArtworkQueue(): List<QueuedArtwork> {
    val raw = prefs.getString(KEY_QUEUE_JSON, null) ?: return emptyList()
    return try {
      val array = JSONArray(raw)
      buildList {
        for (i in 0 until array.length()) {
          val obj = array.optJSONObject(i) ?: continue
          val imageUrl = obj.optString("imageUrl", "")
          if (imageUrl.isBlank()) continue
          add(
            QueuedArtwork(
              id = obj.optString("id", "art-$i"),
              title = obj.optString("title", "Untitled"),
              artist = obj.optString("artist", "Unknown Artist"),
              date = obj.optString("date", ""),
              imageUrl = imageUrl,
              dominantColor = obj.optString("dominantColor", "")
                .ifBlank { WallpaperContract.DEFAULT_MATTE_SOURCE_COLOR }
            )
          )
        }
      }
    } catch (_: Exception) {
      emptyList()
    }
  }

  fun getRecentIds(): List<String> {
    val raw = prefs.getString(KEY_RECENT_IDS, null) ?: return emptyList()
    return try {
      val arr = JSONArray(raw)
      buildList {
        for (i in 0 until arr.length()) {
          val id = arr.optString(i, "")
          if (id.isNotBlank()) add(id)
        }
      }
    } catch (_: Exception) {
      emptyList()
    }
  }

  fun recordAppliedArtwork(id: String, title: String, appliedAtIso: String) {
    val updated = (listOf(id) + getRecentIds().filterNot { it == id }).take(MAX_RECENT_IDS)
    val jsonArr = JSONArray()
    updated.forEach { jsonArr.put(it) }

    prefs.edit()
      .putString(KEY_RECENT_IDS, jsonArr.toString())
      .putString(KEY_LAST_RUN_AT, appliedAtIso)
      .putString(KEY_LAST_ARTWORK_ID, id)
      .putString(KEY_LAST_ARTWORK_TITLE, title)
      .remove(KEY_LAST_ERROR)
      .apply()
  }

  fun recordError(message: String) {
    prefs.edit().putString(KEY_LAST_ERROR, message).apply()
  }

  fun getLastRunAt(): String? = prefs.getString(KEY_LAST_RUN_AT, null)
  fun getLastArtworkId(): String? = prefs.getString(KEY_LAST_ARTWORK_ID, null)
  fun getLastArtworkTitle(): String? = prefs.getString(KEY_LAST_ARTWORK_TITLE, null)
  fun getLastError(): String? = prefs.getString(KEY_LAST_ERROR, null)

  companion object {
    private const val PREFS_NAME = "atelier_wallpaper_prefs"
    private const val MAX_RECENT_IDS = 60

    private const val KEY_ENABLED = "enabled"
    private const val KEY_HOUR = "hour"
    private const val KEY_MINUTE = "minute"
    private const val KEY_TARGET = "target"
    private const val KEY_FRAMING = "framing"
    private const val KEY_SHOW_CAPTION = "show_caption"
    private const val KEY_COLLECTION = "collection"
    private const val KEY_FALLBACK_QUERY = "fallback_query"
    private const val KEY_WIFI_ONLY = "wifi_only"
    private const val KEY_QUEUE_JSON = "artwork_queue_json"
    private const val KEY_RECENT_IDS = "recent_ids_json"
    private const val KEY_LAST_RUN_AT = "last_run_at"
    private const val KEY_LAST_ARTWORK_ID = "last_artwork_id"
    private const val KEY_LAST_ARTWORK_TITLE = "last_artwork_title"
    private const val KEY_LAST_ERROR = "last_error"
  }
}
