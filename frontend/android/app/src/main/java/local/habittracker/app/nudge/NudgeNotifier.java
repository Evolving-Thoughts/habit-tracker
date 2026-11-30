package local.habittracker.app.nudge;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import local.habittracker.app.MainActivity;
import local.habittracker.app.R;

/**
 * The nudge as a notification (docs/nudges.md), one at a time, each stage
 * replacing the one before:
 * 1 „Bist du schon an „X“?“ (Stoppuhr starten · Gleich · Heute frei),
 * 2 „Nur 5 Minuten?“ (5 Minuten starten · Gleich · Heute frei),
 * 3 „Reinkommen mit der Fokus-Sperre?“ (10 Minuten sperren · Gleich · Heute frei).
 * Android shows at most three buttons, so the very first nudge trades
 * „Gleich“ (swiping it away does the same) for „Erinnerungen ausschalten“.
 * „Heute frei“ opens the app with its question.
 */
public final class NudgeNotifier {
    static final String CHANNEL = "nudges";
    static final int NOTIFICATION = 4712;
    /** MainActivity's extra: „Heute frei“ was tapped; the page asks. */
    public static final String EXTRA_DAY_OFF = "local.habittracker.app.NUDGE_DAY_OFF";

    private NudgeNotifier() {}

    /** Android 13 and newer ask; before that the app may unless switched off. */
    public static boolean allowed(Context context) {
        if (Build.VERSION.SDK_INT >= 33
            && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    /** Shows the nudge of `stage`; false when the phone does not let it. */
    static boolean show(Context context, int stage, NudgeServerState state, boolean first) {
        if (!allowed(context)) return false;
        ensureChannel(context);
        String title = state.hasFocus() ? state.focusTitle : null;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentIntent(openApp(context, false))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH);
        if (stage == 1) {
            builder.setContentTitle(
                title != null ? context.getString(R.string.nudge_stage1_title, title) : context.getString(R.string.nudge_stage1_title_plain)
            );
            builder.addAction(0, context.getString(R.string.nudge_start_stopwatch), primary(context, NudgeActionReceiver.START, 0, state));
        } else if (stage == 2) {
            builder.setContentTitle(context.getString(R.string.nudge_stage2_title));
            if (title != null) builder.setContentText(context.getString(R.string.nudge_quest, title));
            builder.addAction(0, context.getString(R.string.nudge_start_five), primary(context, NudgeActionReceiver.START, 5, state));
        } else {
            builder.setContentTitle(context.getString(R.string.nudge_stage3_title));
            if (title != null) builder.setContentText(context.getString(R.string.nudge_quest, title));
            builder.addAction(0, context.getString(R.string.nudge_block_ten), primary(context, NudgeActionReceiver.BLOCK, 10, state));
        }
        if (first) {
            builder.setContentText(context.getString(R.string.nudge_swipe_later));
        } else {
            builder.addAction(0, context.getString(R.string.nudge_later), action(context, NudgeActionReceiver.LATER, 0, state));
        }
        builder.addAction(0, context.getString(R.string.nudge_day_off), openApp(context, true));
        if (first) {
            builder.addAction(0, context.getString(R.string.nudge_switch_off), action(context, NudgeActionReceiver.OFF, 0, state));
        }
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION, builder.build());
            return true;
        } catch (SecurityException error) {
            return false;
        }
    }

    public static void cancel(Context context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION);
    }

    private static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL,
            context.getString(R.string.nudge_channel),
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription(context.getString(R.string.nudge_channel_description));
        manager.createNotificationChannel(channel);
    }

    private static PendingIntent openApp(Context context, boolean dayOff) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (dayOff) intent.putExtra(EXTRA_DAY_OFF, true);
        return PendingIntent.getActivity(
            context,
            dayOff ? 2 : 1,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    /**
     * The stage's own button. Without a focus quest it opens the app on
     * Heute, where the person picks one: Android does not let a broadcast
     * from a notification open an activity.
     */
    private static PendingIntent primary(Context context, String what, int minutes, NudgeServerState state) {
        return state.hasFocus() ? action(context, what, minutes, state) : openApp(context, false);
    }

    /** A start from a nudge did not reach the server: say so, a tap opens the app. */
    static void showFailed(Context context) {
        if (!allowed(context)) return;
        ensureChannel(context);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle(context.getString(R.string.nudge_failed_title))
            .setContentText(context.getString(R.string.nudge_failed_text))
            .setContentIntent(openApp(context, false))
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION, builder.build());
        } catch (SecurityException ignored) {
            // Notifications were switched off meanwhile.
        }
    }

    private static PendingIntent action(Context context, String what, int minutes, NudgeServerState state) {
        Intent intent = new Intent(context, NudgeActionReceiver.class)
            .setAction(what)
            .putExtra(NudgeActionReceiver.EXTRA_MINUTES, minutes)
            .putExtra(NudgeActionReceiver.EXTRA_KIND, state.focusKind)
            .putExtra(NudgeActionReceiver.EXTRA_ID, state.focusId)
            .putExtra(NudgeActionReceiver.EXTRA_REPLACE, state.openTimerId);
        return PendingIntent.getBroadcast(
            context,
            what.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
