package local.habittracker.app.widgets

import android.content.Context
import android.os.Build
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import kotlin.reflect.KClass
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import local.habittracker.app.R

/**
 * The widget picker's previews (docs/widgets.md). From Android 15 the
 * launcher shows the real widgets drawn with a sample day, handed over once
 * per installed version: Android allows only a few hand-overs an hour. Until
 * then, and on Android 12 to 14, it shows the fixed layouts
 * `widget_*_preview.xml` with the same day.
 */
object WidgetPreviews {
    private const val PREFS = "widget_previews"
    private const val PUBLISHED_FOR = "published_for"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val receivers: List<KClass<out GlanceAppWidgetReceiver>> =
        listOf(TodayWidgetReceiver::class, QuickAddWidgetReceiver::class)

    /** Open first, then done, as the copy orders them (TodayPatch.kt). */
    fun today(context: Context): TodayView.Day = TodayView.Day(
        rows = listOf(
            CopyRow(TickTarget.Quest(-1), context.getString(R.string.widget_preview_quest_one), null, done = false),
            CopyRow(TickTarget.Quest(-2), context.getString(R.string.widget_preview_quest_two), context.getString(R.string.widget_preview_time_two), done = false),
            CopyRow(TickTarget.Quest(-3), context.getString(R.string.widget_preview_quest_three), null, done = false),
            CopyRow(TickTarget.Quest(-4), context.getString(R.string.widget_preview_quest_four), context.getString(R.string.widget_preview_time_four), done = true),
        ),
        stamp = null,
    )

    /** Hands the previews over after an install or update; a refused one tries again on the next start. */
    fun publish(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) return
        val app = context.applicationContext
        val installed = app.packageManager.getPackageInfo(app.packageName, 0).lastUpdateTime
        val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (prefs.getLong(PUBLISHED_FOR, 0L) == installed) return
        scope.launch {
            val manager = GlanceAppWidgetManager(app)
            val handedOver = receivers.all { receiver ->
                runCatching { manager.setWidgetPreviews(receiver) }.getOrNull() ==
                    GlanceAppWidgetManager.SET_WIDGET_PREVIEWS_RESULT_SUCCESS
            }
            if (handedOver) prefs.edit().putLong(PUBLISHED_FOR, installed).apply()
        }
    }
}
