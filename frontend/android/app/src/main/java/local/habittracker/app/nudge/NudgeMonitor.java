package local.habittracker.app.nudge;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import local.habittracker.app.focus.FocusBlockController;
import local.habittracker.app.focus.FocusBlockPolicy;
import local.habittracker.app.focus.FocusBlockState;
import local.habittracker.app.focus.FocusBlockStore;

/**
 * Nudges against procrastination on the phone (docs/nudges.md). Lives in
 * the Fokus-Sperre's accessibility service, which tells it each app that
 * comes to the front: it keeps the distraction clock (NudgeTracker) for
 * the apps the Fokus-Sperre's lists call distracting and shows the nudge
 * NudgePolicy says is due. It asks the server for the rest
 * (GET /api/nudges/state) on a fixed beat, every minute within the work
 * hours and every ten outside them, never because of an app: which apps
 * run stays on the phone, and so does when.
 */
public final class NudgeMonitor {
    private static final long TICK_MS = 30_000;
    /** The system's own overlays and keyboards come and go over an app; they change nothing. */
    private static final String SYSTEM_UI = "com.android.systemui";

    private static volatile NudgeMonitor current;

    private final Context app;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final NudgeTracker tracker = new NudgeTracker();
    private final Set<String> fixedAllowed;
    private final Set<String> overlays = new HashSet<String>();
    // Main thread only from here.
    private NudgeServerState state;
    private long lastPollMs;
    private boolean polling;
    /** The first nudge was shown here; the server hears it, the next poll confirms. */
    private boolean firstShownHere;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            pollIfDue();
            evaluate();
            main.postDelayed(this, TICK_MS);
        }
    };

    public NudgeMonitor(Context context) {
        app = context.getApplicationContext();
        fixedAllowed = FocusBlockController.fixedAllowed(app);
        overlays.add(SYSTEM_UI);
        InputMethodManager input = (InputMethodManager) app.getSystemService(Context.INPUT_METHOD_SERVICE);
        if (input != null) {
            for (InputMethodInfo method : input.getEnabledInputMethodList()) overlays.add(method.getPackageName());
        }
    }

    public void start() {
        current = this;
        main.post(tick);
    }

    public void stop() {
        main.removeCallbacks(tick);
        if (current == this) current = null;
        network.shutdownNow();
    }

    /** The app in front changed (main thread). */
    public void onForeground(String packageName) {
        if (packageName == null || overlays.contains(packageName)) return;
        FocusBlockState lists = FocusBlockStore.load(app);
        boolean distracting = FocusBlockPolicy.isPackageBlocked(packageName, lists, fixedAllowed);
        tracker.foreground(distracting, System.currentTimeMillis());
        evaluate();
    }

    /** A nudge started the stopwatch: the person acted. */
    static void acted() {
        NudgeMonitor monitor = current;
        if (monitor == null) return;
        monitor.main.post(() -> {
            NudgeServerState known = monitor.state;
            if (known != null) monitor.state = known.with(true, known.active, known.dayOff, known.firstNudgeShown);
            monitor.tracker.startOver(System.currentTimeMillis());
        });
    }

    /** „Erinnerungen ausschalten“ reached the server. */
    static void switchedOff() {
        NudgeMonitor monitor = current;
        if (monitor == null) return;
        monitor.main.post(() -> {
            NudgeServerState known = monitor.state;
            if (known != null) monitor.state = known.with(known.stopwatchRunning, false, known.dayOff, true);
        });
    }

    private void evaluate() {
        long now = System.currentTimeMillis();
        boolean blockActive = FocusBlockStore.load(app).isActive(now);
        NudgeServerState known = state;
        int stage = NudgePolicy.step(tracker, known, now, blockActive);
        if (stage == 0) return;
        boolean first = !known.firstNudgeShown && !firstShownHere;
        if (!NudgeNotifier.show(app, stage, known, first)) return;
        tracker.shown(now);
        if (first) {
            firstShownHere = true;
            network.execute(() -> NudgeApi.markFirstShown(app));
        }
    }

    private void pollIfDue() {
        long now = System.currentTimeMillis();
        if (polling || now - lastPollMs < NudgePolicy.pollIntervalMs(state)) return;
        lastPollMs = now;
        polling = true;
        try {
            network.execute(() -> {
                NudgeServerState answer = NudgeApi.state(app);
                main.post(() -> {
                    polling = false;
                    if (answer == null) return;
                    state = answer;
                    evaluate();
                });
            });
        } catch (RuntimeException stopped) {
            polling = false;
        }
    }
}
