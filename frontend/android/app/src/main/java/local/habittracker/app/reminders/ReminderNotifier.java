package local.habittracker.app.reminders;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import local.habittracker.app.MainActivity;
import local.habittracker.app.R;
import local.habittracker.app.nudge.NudgeNotifier;

/**
 * A reminder as a notification (docs/native-notifications.md). The Soll has
 * its own channel with high importance (it shows over other apps); the
 * daily reminders share a quiet one, so either can be switched off in
 * Android. One notification per kind, the newer replacing the older. On the
 * lock screen only the kind shows, never a title of the person's own.
 * A tap opens the app on the reminder's path.
 */
final class ReminderNotifier {
    static final String CHANNEL_TIMER = "reminder_timer";
    static final String CHANNEL_DAILY = "reminder_daily";
    /** MainActivity's extra: the app's path to open. */
    static final String EXTRA_OPEN = "local.habittracker.app.REMINDER_OPEN";
    static final String[] KINDS = { "timer", "day-best", "challenge", "work-start", "work-goal" };
    private static final int BASE_ID = 4800;

    private ReminderNotifier() {}

    static boolean allowed(Context context) {
        return NudgeNotifier.allowed(context);
    }

    /** False when the phone does not let the app show it. */
    static boolean show(Context context, Reminder reminder) {
        if (!allowed(context)) return false;
        ensureChannels(context);
        boolean timer = "timer".equals(reminder.kind);
        String channel = timer ? CHANNEL_TIMER : CHANNEL_DAILY;
        Notification publicVersion = new NotificationCompat.Builder(context, channel)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(context.getString(timer ? R.string.reminder_public_timer : R.string.reminder_public_daily))
            .build();
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channel)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(reminder.title)
            .setContentText(reminder.body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(reminder.body))
            .setContentIntent(open(context, reminder))
            .setAutoCancel(true)
            .setCategory(categoryOf(reminder.kind))
            .setPriority(timer ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicVersion);
        try {
            NotificationManagerCompat.from(context).notify(idOf(reminder.kind), builder.build());
            return true;
        } catch (SecurityException error) {
            return false;
        }
    }

    /** Signed out: nothing of the person stays in the notification shade. */
    static void cancelAll(Context context) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        for (String kind : KINDS) manager.cancel(idOf(kind));
    }

    /**
     * Every kind is a reminder, never an alarm: Bitte nicht stören lets
     * alarms ring by default, reminders only when the person allows them
     * there (or gives the app an exception).
     */
    static String categoryOf(String kind) {
        return NotificationCompat.CATEGORY_REMINDER;
    }

    private static int idOf(String kind) {
        switch (kind) {
            case "timer":
                return BASE_ID + 1;
            case "day-best":
                return BASE_ID + 2;
            case "challenge":
                return BASE_ID + 3;
            case "work-goal":
                return BASE_ID + 5;
            default:
                return BASE_ID + 4;
        }
    }

    private static PendingIntent open(Context context, Reminder reminder) {
        Intent intent = new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(EXTRA_OPEN, reminder.open);
        return PendingIntent.getActivity(
            context,
            idOf(reminder.kind),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static void ensureChannels(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (manager.getNotificationChannel(CHANNEL_TIMER) == null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_TIMER,
                context.getString(R.string.reminder_channel_timer),
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription(context.getString(R.string.reminder_channel_timer_description));
            manager.createNotificationChannel(channel);
        }
        if (manager.getNotificationChannel(CHANNEL_DAILY) == null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_DAILY,
                context.getString(R.string.reminder_channel_daily),
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription(context.getString(R.string.reminder_channel_daily_description));
            manager.createNotificationChannel(channel);
        }
    }
}
