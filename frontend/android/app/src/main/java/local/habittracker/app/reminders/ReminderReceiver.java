package local.habittracker.app.reminders;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The reminders' own alarms (ReminderSync): each runs one pass. */
public class ReminderReceiver extends BroadcastReceiver {
    static final String ALARM = "local.habittracker.app.reminders.ALARM";

    @Override
    public void onReceive(Context context, Intent intent) {
        final PendingResult pending = goAsync();
        ReminderSync.request(context, pending::finish);
    }
}
