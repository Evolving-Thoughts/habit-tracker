package local.habittracker.app.reminders;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import local.habittracker.app.widgets.WidgetSync;

/**
 * One pass over the reminders (docs/native-notifications.md): ask the
 * server for today's plan (the last one when it cannot be reached), show
 * what is due and not shown yet, and set two alarms: one waking the phone
 * for the next reminder (exact where Android allows it), one asking again
 * in 15 minutes that waits for the phone to wake on its own. Passes run one
 * after another on one thread, so two never show the same reminder.
 */
public final class ReminderSync {
    private static final ExecutorService worker = Executors.newSingleThreadExecutor();
    private static final int ALARM_DUE = 1;
    private static final int ALARM_REFRESH = 2;

    private ReminderSync() {}

    /** Runs a pass; `done` (may be null) runs after it, on the worker. */
    public static void request(Context context, Runnable done) {
        final Context app = context.getApplicationContext();
        worker.execute(() -> {
            try {
                run(app);
            } finally {
                if (done != null) done.run();
            }
        });
    }

    /** Signed out: no alarms, no plan, nothing left on screen. */
    static void forget(Context context) {
        final Context app = context.getApplicationContext();
        worker.execute(() -> {
            ReminderStore.clear(app);
            cancelAlarms(app);
            ReminderNotifier.cancelAll(app);
        });
    }

    private static void run(Context context) {
        String address = ReminderStore.scheduleUrl(context);
        if (address == null) {
            cancelAlarms(context);
            return;
        }
        List<Reminder> plan = ReminderApi.schedule(address);
        if (plan == ReminderApi.SIGNED_OUT) {
            ReminderStore.clear(context);
            cancelAlarms(context);
            ReminderNotifier.cancelAll(context);
            return;
        }
        if (plan != null) ReminderStore.savePlan(context, plan);
        else plan = ReminderStore.plan(context);
        // The stopwatch notification learns of a stopwatch started, paused or ended elsewhere.
        WidgetSync.refreshStopwatch(context);

        long now = System.currentTimeMillis();
        Set<String> shown = ReminderStore.shown(context, now);
        for (Reminder reminder : ReminderPolicy.due(plan, shown, now)) {
            // The open app celebrates the work goal itself (docs/celebrations.md).
            boolean celebratedInApp = ReminderPlugin.inForeground && "work-goal".equals(reminder.kind);
            if (celebratedInApp || ReminderNotifier.show(context, reminder)) {
                ReminderStore.markShown(context, reminder);
                shown.add(reminder.key);
            }
        }
        long next = ReminderPolicy.nextDueAt(plan, shown, now);
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        PendingIntent due = alarm(context, ALARM_DUE);
        if (next < 0) alarms.cancel(due);
        else if (exactAllowed(context)) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, due);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, due);
        // Not a wake-up: it fires when the phone wakes anyway, to pick up
        // what changed elsewhere (a stopwatch started on the PC).
        alarms.set(AlarmManager.RTC, now + ReminderPolicy.REFRESH_MS, alarm(context, ALARM_REFRESH));
    }

    /** Whether Android lets the app wake the phone on the minute. */
    static boolean exactAllowed(Context context) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return alarms != null && alarms.canScheduleExactAlarms();
    }

    private static void cancelAlarms(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        alarms.cancel(alarm(context, ALARM_DUE));
        alarms.cancel(alarm(context, ALARM_REFRESH));
    }

    private static PendingIntent alarm(Context context, int which) {
        Intent intent = new Intent(context, ReminderReceiver.class).setAction(ReminderReceiver.ALARM);
        return PendingIntent.getBroadcast(context, which, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
