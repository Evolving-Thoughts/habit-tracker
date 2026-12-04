package local.habittracker.app.widgets

import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.Action
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.color.ColorProvider
import androidx.glance.currentState
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextDecoration
import androidx.glance.text.TextStyle
import java.time.ZoneId
import local.habittracker.app.MainActivity
import local.habittracker.app.R

/** Where a tap on a widget or shortcut opens the app (frontend/src/composables/native-widgets.ts). */
object WidgetOpen {
    const val EXTRA = "local.habittracker.app.OPEN"
    const val TODAY = "heute"
    const val NEW_QUEST = "neue-quest"
    const val FOCUS = "fokus"

    fun action(context: Context, place: String): Action = actionStartActivity(
        Intent(context, MainActivity::class.java)
            .setAction("local.habittracker.app.OPEN_$place")
            .putExtra(EXTRA, place)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
    )
}

/** A tap on a ring or the stopwatch's button. */
class TickAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val target = TickTarget.parse(parameters[TARGET] ?: return) ?: return
        WidgetSync.tap(context, target, parameters[ON] ?: return)
    }

    companion object {
        val TARGET = ActionParameters.Key<String>("target")
        val ON = ActionParameters.Key<Boolean>("on")

        fun of(target: TickTarget, on: Boolean): Action =
            actionRunCallback<TickAction>(actionParametersOf(TARGET to target.key, ON to on))
    }
}

// The tokens of frontend/src/style.css, light and dark (res/values*/widget_colors.xml for the drawables).
private val ink = ColorProvider(day = Color(0xFF2B1D16), night = Color(0xFFF6E9DF))
private val inkMuted = ColorProvider(day = Color(0xFF6B4D3D), night = Color(0xFFCDB4A4))
private val inkSoft = ColorProvider(day = Color(0xFF7A5846), night = Color(0xFFAD9281))
private val onAction = ColorProvider(day = Color(0xFFFFFFFF), night = Color(0xFF2B1408))

/** Glance draws again on every change the widgets' store makes (WidgetSync.VERSION). */
@Composable
private fun watchStore(context: Context): WidgetState {
    currentState(WidgetSync.VERSION)
    return WidgetStore.read(context)
}

class TodayWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val state = watchStore(context)
            TodayContent(
                context,
                WidgetViews.today(state.config != null, state.copy, state.queue, System.currentTimeMillis(), ZoneId.systemDefault()),
            )
        }
    }
}

class StopwatchWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val state = watchStore(context)
            StopwatchContent(context, WidgetViews.stopwatch(state.config != null, state.copy, state.queue, System.currentTimeMillis()))
        }
    }
}

class QuickAddWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent { QuickAddContent(context) }
    }
}

class TodayWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TodayWidget()
}

class StopwatchWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = StopwatchWidget()
}

class QuickAddWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = QuickAddWidget()
}

@Composable
private fun TodayContent(context: Context, view: TodayView) {
    Column(
        GlanceModifier.fillMaxSize().background(ImageProvider(R.drawable.widget_background)).padding(12.dp),
    ) {
        Row(GlanceModifier.fillMaxWidth().padding(start = 4.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(GlanceModifier.defaultWeight().clickable(WidgetOpen.action(context, WidgetOpen.TODAY))) {
                Text("Heute", style = TextStyle(color = ink, fontSize = 20.sp, fontWeight = FontWeight.Bold))
                if (view is TodayView.Day && view.stamp != null) {
                    Text(view.stamp, style = TextStyle(color = inkSoft, fontSize = 12.sp))
                }
            }
            if (view != TodayView.SignedOut) {
                Box(
                    GlanceModifier.size(40.dp)
                        .background(ImageProvider(R.drawable.widget_circle))
                        .clickable(WidgetOpen.action(context, WidgetOpen.NEW_QUEST)),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(ImageProvider(R.drawable.widget_icon_plus), contentDescription = "Quest hinzufügen", modifier = GlanceModifier.size(22.dp))
                }
            }
        }
        when (view) {
            TodayView.SignedOut -> SignIn(context)
            TodayView.NoCopy -> Calm(context, "Öffne die App einmal, dann steht dein Tag hier.")
            is TodayView.Day ->
                if (view.rows.isEmpty()) {
                    Calm(context, "Für heute ist nichts geplant.")
                } else {
                    LazyColumn(GlanceModifier.fillMaxSize()) {
                        items(view.rows, itemId = { it.target.key.hashCode().toLong() }) { row -> DayRow(context, row) }
                    }
                }
        }
    }
}

@Composable
private fun DayRow(context: Context, row: CopyRow) {
    Box(GlanceModifier.fillMaxWidth().padding(vertical = 2.dp)) {
        Row(
            GlanceModifier.fillMaxWidth().background(ImageProvider(R.drawable.widget_row)).padding(end = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(GlanceModifier.size(48.dp).clickable(TickAction.of(row.target, !row.done)), contentAlignment = Alignment.Center) {
                Image(
                    ImageProvider(if (row.done) R.drawable.widget_ring_done else R.drawable.widget_ring),
                    contentDescription = if (row.done) "„${row.title}“ wieder öffnen" else "„${row.title}“ abhaken",
                    modifier = GlanceModifier.size(28.dp),
                )
            }
            if (row.time != null) {
                Text(row.time, style = TextStyle(color = inkMuted, fontSize = 13.sp, fontWeight = FontWeight.Medium), modifier = GlanceModifier.padding(end = 8.dp))
            }
            Text(
                row.title,
                maxLines = 2,
                modifier = GlanceModifier.defaultWeight().padding(vertical = 10.dp).clickable(WidgetOpen.action(context, WidgetOpen.TODAY)),
                style = if (row.done) {
                    TextStyle(color = inkSoft, fontSize = 15.sp, textDecoration = TextDecoration.LineThrough)
                } else {
                    TextStyle(color = ink, fontSize = 15.sp, fontWeight = FontWeight.Medium)
                },
            )
        }
    }
}

@Composable
private fun StopwatchContent(context: Context, view: StopwatchView) {
    Row(
        GlanceModifier.fillMaxSize().background(ImageProvider(R.drawable.widget_background)).padding(horizontal = 16.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        when (view) {
            StopwatchView.SignedOut -> SignIn(context)
            StopwatchView.None -> Row(
                GlanceModifier.fillMaxSize().clickable(WidgetOpen.action(context, WidgetOpen.TODAY)),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Image(ImageProvider(R.drawable.widget_icon_timer), contentDescription = null, modifier = GlanceModifier.size(22.dp))
                Spacer(GlanceModifier.width(10.dp))
                Text("Keine Stoppuhr", style = TextStyle(color = inkMuted, fontSize = 15.sp, fontWeight = FontWeight.Medium))
            }
            is StopwatchView.Shown -> {
                val stopwatch = view.stopwatch
                Column(GlanceModifier.defaultWeight().clickable(WidgetOpen.action(context, WidgetOpen.FOCUS))) {
                    Text(
                        if (stopwatch.running) stopwatch.title else "Pausiert · ${stopwatch.title}",
                        maxLines = 1,
                        style = TextStyle(color = inkMuted, fontSize = 13.sp, fontWeight = FontWeight.Bold),
                    )
                    AndroidRemoteViews(chronometer(context, stopwatch))
                }
                Box(
                    GlanceModifier.size(48.dp)
                        .background(ImageProvider(R.drawable.widget_circle))
                        .clickable(TickAction.of(TickTarget.Stopwatch(stopwatch.timerId), !stopwatch.running)),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(
                        ImageProvider(if (stopwatch.running) R.drawable.widget_icon_pause else R.drawable.widget_icon_play),
                        contentDescription = if (stopwatch.running) "Pausieren" else "Fortsetzen",
                        modifier = GlanceModifier.size(24.dp),
                    )
                }
            }
        }
    }
}

private fun chronometer(context: Context, stopwatch: CopyStopwatch): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.widget_chronometer)
    val worked = stopwatch.elapsedAt(System.currentTimeMillis())
    views.setChronometer(R.id.widget_chronometer, SystemClock.elapsedRealtime() - worked, null, stopwatch.running)
    return views
}

@Composable
private fun QuickAddContent(context: Context) {
    Box(GlanceModifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Row(
            GlanceModifier.fillMaxWidth().height(52.dp).padding(horizontal = 16.dp)
                .background(ImageProvider(R.drawable.widget_pill))
                .clickable(WidgetOpen.action(context, WidgetOpen.NEW_QUEST)),
            verticalAlignment = Alignment.CenterVertically,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Image(ImageProvider(R.drawable.widget_icon_plus), contentDescription = null, modifier = GlanceModifier.size(22.dp))
            Spacer(GlanceModifier.width(8.dp))
            Text("Neue Quest", maxLines = 1, style = TextStyle(color = onAction, fontSize = 16.sp, fontWeight = FontWeight.Bold))
        }
    }
}

@Composable
private fun SignIn(context: Context) {
    Box(GlanceModifier.fillMaxSize().clickable(WidgetOpen.action(context, WidgetOpen.TODAY)), contentAlignment = Alignment.Center) {
        Text("In der App anmelden", style = TextStyle(color = ink, fontSize = 15.sp, fontWeight = FontWeight.Bold))
    }
}

@Composable
private fun Calm(context: Context, line: String) {
    Box(
        GlanceModifier.fillMaxSize().padding(horizontal = 8.dp).clickable(WidgetOpen.action(context, WidgetOpen.TODAY)),
        contentAlignment = Alignment.Center,
    ) {
        Text(line, style = TextStyle(color = inkMuted, fontSize = 15.sp))
    }
}
