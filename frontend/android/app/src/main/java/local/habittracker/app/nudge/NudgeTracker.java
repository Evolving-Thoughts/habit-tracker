package local.habittracker.app.nudge;

/**
 * The distraction clock of the nudges (docs/nudges.md): time spent in
 * distracting apps since the last start-over, and which nudge comes next.
 * Short trips out (a call, the launcher) pause the clock; leaving the
 * distracting apps for three minutes starts it over. The first nudge comes
 * at the allowance, each further one five minutes of distraction after the
 * last: stage 1, 2, then 3 again and again. Plain Java, no Android types,
 * so it runs in JVM tests.
 */
public final class NudgeTracker {
    public static final long MINUTE_MS = 60_000L;
    /** Between two nudges, on the distraction clock. */
    public static final long STEP_MS = 5 * MINUTE_MS;
    /** Away from distracting apps this long: start over. */
    public static final long AWAY_RESET_MS = 3 * MINUTE_MS;
    public static final int LAST_STAGE = 3;

    private boolean distracted;
    private long segmentStartMs;
    private long accumulatedMs;
    private long awaySinceMs = -1;
    private int shown;
    private long lastShownAtMs;

    /** The app in front changed: distracting or not. */
    public void foreground(boolean distracting, long nowMs) {
        expireAway(nowMs);
        if (distracting == distracted) return;
        if (distracting) {
            distracted = true;
            segmentStartMs = nowMs;
            awaySinceMs = -1;
        } else {
            accumulatedMs += Math.max(0, nowMs - segmentStartMs);
            distracted = false;
            awaySinceMs = nowMs;
        }
    }

    /** The person acted (a stopwatch runs, a day off) or nudges do not apply now. */
    public void startOver(long nowMs) {
        accumulatedMs = 0;
        shown = 0;
        lastShownAtMs = 0;
        awaySinceMs = distracted ? -1 : awaySinceMs;
        if (distracted) segmentStartMs = nowMs;
    }

    public boolean isDistracted() {
        return distracted;
    }

    /** Time in distracting apps since the last start-over. */
    public long distractedMs(long nowMs) {
        expireAway(nowMs);
        return accumulatedMs + (distracted ? Math.max(0, nowMs - segmentStartMs) : 0);
    }

    /**
     * The stage of the nudge due now (1 to 3), or 0 when none is. Only while
     * a distracting app is in front.
     */
    public int due(long nowMs, long allowanceMs) {
        long clock = distractedMs(nowMs);
        if (!distracted) return 0;
        long dueAt = shown == 0 ? allowanceMs : lastShownAtMs + STEP_MS;
        if (clock < dueAt) return 0;
        return Math.min(shown + 1, LAST_STAGE);
    }

    /** The nudge due now was shown. */
    public void shown(long nowMs) {
        lastShownAtMs = distractedMs(nowMs);
        shown++;
    }

    public int shownCount() {
        return shown;
    }

    private void expireAway(long nowMs) {
        if (!distracted && awaySinceMs >= 0 && nowMs - awaySinceMs >= AWAY_RESET_MS) {
            accumulatedMs = 0;
            shown = 0;
            lastShownAtMs = 0;
            awaySinceMs = -1;
        }
    }
}
