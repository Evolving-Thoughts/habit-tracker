package local.habittracker.app.widgets

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import local.habittracker.app.MainActivity
import local.habittracker.app.R
import local.habittracker.app.nudge.NudgeNotifier

/**
 * The stopwatch as an ongoing notification (docs/widgets.md): title, the
 * time counting as a chronometer or standing still as text, and Pausieren
 * or Fortsetzen. On Android 16 and newer it asks to be promoted to a Live
 * Update, which shows it as a chip in the status bar. Only with the
 * notification permission of the reminders (docs/native-notifications.md);
 * on the lock screen only "Stoppuhr", never the person's title.
 */
object StopwatchNotifier {
    const val CHANNEL = "stopwatch_ongoing"
    private const val ID = 4900

    fun show(context: Context, notice: StopwatchNotice) {
        val manager = NotificationManagerCompat.from(context)
        if (notice == StopwatchNotice.Hidden || !NudgeNotifier.allowed(context)) {
            manager.cancel(ID)
            return
        }
        ensureChannel(context)
        try {
            manager.notify(ID, build(context, notice, private = true).setPublicVersion(build(context, notice, private = false).build()).build())
        } catch (error: SecurityException) {
            // The permission went away between the check and now.
        }
    }

    private fun build(context: Context, notice: StopwatchNotice, private: Boolean): NotificationCompat.Builder {
        val builder = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.notification_stopwatch)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setVisibility(if (private) NotificationCompat.VISIBILITY_PRIVATE else NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openFocus(context))
            .setRequestPromotedOngoing(true)
        when (notice) {
            is StopwatchNotice.Running -> builder
                .setContentTitle(if (private) notice.title else context.getString(R.string.stopwatch_public_title))
                .setWhen(notice.startedAtMs)
                .setShowWhen(true)
                .setUsesChronometer(true)
                .addAction(R.drawable.notification_pause, context.getString(R.string.stopwatch_pause), tap(context, notice.timerId, false))
            is StopwatchNotice.Paused -> builder
                .setContentTitle(if (private) notice.title else context.getString(R.string.stopwatch_public_title))
                .setContentText(context.getString(R.string.stopwatch_paused, notice.clock))
                .setShowWhen(false)
                .setShortCriticalText(notice.clock)
                .addAction(R.drawable.notification_play, context.getString(R.string.stopwatch_resume), tap(context, notice.timerId, true))
            StopwatchNotice.Hidden -> Unit
        }
        return builder
    }

    private fun openFocus(context: Context): PendingIntent = PendingIntent.getActivity(
        context,
        ID,
        Intent(context, MainActivity::class.java)
            .setAction("local.habittracker.app.OPEN_${WidgetOpen.FOCUS}")
            .putExtra(WidgetOpen.EXTRA, WidgetOpen.FOCUS)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun tap(context: Context, timerId: String, on: Boolean): PendingIntent = PendingIntent.getBroadcast(
        context,
        ID,
        Intent(context, StopwatchActionReceiver::class.java)
            .putExtra(StopwatchActionReceiver.TIMER, timerId)
            .putExtra(StopwatchActionReceiver.ON, on),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun ensureChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL) != null) return
        val channel = NotificationChannel(CHANNEL, context.getString(R.string.stopwatch_channel), NotificationManager.IMPORTANCE_LOW)
        channel.description = context.getString(R.string.stopwatch_channel_description)
        channel.setSound(null, null)
        channel.setShowBadge(false)
        manager.createNotificationChannel(channel)
    }
}

/** Pausieren or Fortsetzen in the notification: the same queue as a widget tap. */
class StopwatchActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val timerId = intent.getStringExtra(TIMER) ?: return
        if (!intent.hasExtra(ON)) return
        val on = intent.getBooleanExtra(ON, false)
        val pending = goAsync()
        scope.launch {
            try {
                WidgetSync.tap(context, TickTarget.Stopwatch(timerId), on)
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val TIMER = "timer"
        const val ON = "on"
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}
