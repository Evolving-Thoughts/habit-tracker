package local.habittracker.app.reminders;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Android's own broadcasts that drop or shift the reminders' alarms: the
 * phone starting, the app updated, the clock or time zone changed, exact
 * alarms granted. Exported for the system, so it only takes those actions
 * and then runs a pass like the alarms do.
 */
public class ReminderSystemReceiver extends BroadcastReceiver {
    private static final String[] ACTIONS = {
        Intent.ACTION_BOOT_COMPLETED,
        Intent.ACTION_MY_PACKAGE_REPLACED,
        Intent.ACTION_TIME_CHANGED,
        Intent.ACTION_TIMEZONE_CHANGED,
        "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED",
    };

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        boolean known = false;
        for (String candidate : ACTIONS) known |= candidate.equals(action);
        if (!known) return;
        final PendingResult pending = goAsync();
        ReminderSync.request(context, pending::finish);
    }
}
