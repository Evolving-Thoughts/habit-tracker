package local.habittracker.app.nudge;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import local.habittracker.app.focus.FocusBlockSync;

/**
 * The buttons of a nudge (NudgeNotifier), handled without opening the app:
 * start the stopwatch on the focus quest (with a Soll of 5 or 10 minutes),
 * add a block for it ("10 Minuten sperren", as "Sperre starten" in the
 * Fokus-Modus does), "Gleich", or switch the nudges off. When the server
 * cannot be reached, a quiet notification says so and opens the app.
 */
public class NudgeActionReceiver extends BroadcastReceiver {
    static final String START = "local.habittracker.app.nudge.START";
    static final String BLOCK = "local.habittracker.app.nudge.BLOCK";
    static final String LATER = "local.habittracker.app.nudge.LATER";
    static final String OFF = "local.habittracker.app.nudge.OFF";
    static final String EXTRA_MINUTES = "minutes";
    static final String EXTRA_KIND = "kind";
    static final String EXTRA_ID = "id";
    static final String EXTRA_REPLACE = "replaceTimerId";

    private static final ExecutorService network = Executors.newSingleThreadExecutor();

    @Override
    public void onReceive(Context context, Intent intent) {
        final Context app = context.getApplicationContext();
        final String what = intent.getAction();
        NudgeNotifier.cancel(app);
        if (what == null || LATER.equals(what)) return;
        final String kind = intent.getStringExtra(EXTRA_KIND);
        final long id = intent.getLongExtra(EXTRA_ID, 0);
        final int minutes = intent.getIntExtra(EXTRA_MINUTES, 0);
        final String replace = intent.getStringExtra(EXTRA_REPLACE);
        final PendingResult pending = goAsync();
        network.execute(() -> {
            try {
                if (OFF.equals(what)) {
                    if (NudgeApi.switchOff(app)) NudgeMonitor.switchedOff();
                    return;
                }
                if (kind == null || !NudgeApi.startStopwatch(app, kind, id, minutes, replace)) {
                    NudgeNotifier.showFailed(app);
                    return;
                }
                NudgeMonitor.acted();
                if (BLOCK.equals(what)) {
                    NudgeApi.startBlock(app);
                    // The phone hears of the block now, not at the next poll.
                    FocusBlockSync.pollNow(app);
                }
            } finally {
                pending.finish();
            }
        });
    }
}
