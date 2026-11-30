package local.habittracker.app.nudge;

/**
 * The rules of the nudges against procrastination (docs/dranbleiben.md › 4,
 * docs/nudges.md) that the phone decides: the pause allowance from the
 * minutes worked today, whether a nudge may come at all, and which one is
 * due. What counts as distracting is the Fokus-Sperre's own rule
 * (FocusBlockPolicy.isPackageBlocked, whether a block holds or not). No
 * Android types, so it runs in JVM tests.
 */
public final class NudgePolicy {
    private NudgePolicy() {}

    public static final long MIN_ALLOWANCE_MS = 5 * NudgeTracker.MINUTE_MS;
    public static final long MAX_ALLOWANCE_MS = 30 * NudgeTracker.MINUTE_MS;

    /**
     * Nothing worked yet: 5 minutes. Otherwise a fifth of the time worked
     * (12 minutes per hour), at least 5 and at most 30 minutes.
     */
    public static long allowanceMs(int workedMinutes) {
        if (workedMinutes <= 0) return MIN_ALLOWANCE_MS;
        long fifth = workedMinutes * NudgeTracker.MINUTE_MS / 5;
        return Math.max(MIN_ALLOWANCE_MS, Math.min(MAX_ALLOWANCE_MS, fifth));
    }

    /** Why no nudge may come now; NONE when one may. */
    public enum Hold {
        NONE,
        /** No answer from the server yet, or too old: wait, keep the clock. */
        UNKNOWN,
        /** Off, no work hours, outside them, a day off: start over. */
        NOT_NOW,
        /** A stopwatch runs (anywhere) or a block holds: the person acted. */
        ACTED,
    }

    /**
     * A "not now" holds longer than an answer is trusted for a nudge: the
     * phone asks only every ten minutes then (`pollIntervalMs`), and time in
     * distracting apps before the work hours begin must not count.
     */
    public static final long NOT_NOW_TRUSTED_MS = 15 * NudgeTracker.MINUTE_MS;

    public static Hold hold(NudgeServerState state, long nowMs, boolean blockActive) {
        if (blockActive) return Hold.ACTED;
        if (state == null || nowMs < state.receivedAtMs) return Hold.UNKNOWN;
        boolean notNow = !state.active || !state.withinWorkHours || state.dayOff;
        if (notNow && nowMs - state.receivedAtMs < NOT_NOW_TRUSTED_MS) return Hold.NOT_NOW;
        if (!state.isFresh(nowMs)) return Hold.UNKNOWN;
        if (state.stopwatchRunning) return Hold.ACTED;
        return notNow ? Hold.NOT_NOW : Hold.NONE;
    }

    /**
     * One look at the clock: the stage of the nudge to show now (1 to 3), or
     * 0. Starts the clock over when the person acted or nudges do not apply.
     * The caller tells the tracker once the nudge is shown (`shown`).
     */
    public static int step(NudgeTracker tracker, NudgeServerState state, long nowMs, boolean blockActive) {
        Hold why = hold(state, nowMs, blockActive);
        if (why == Hold.ACTED || why == Hold.NOT_NOW) {
            tracker.startOver(nowMs);
            return 0;
        }
        if (why == Hold.UNKNOWN) return 0;
        return tracker.due(nowMs, allowanceMs(state.workedMinutes));
    }

    /**
     * The API's base address from the Fokus-Sperre's poll address
     * ("https://host/api/focus-block" → "https://host/api"); null without one.
     */
    public static String apiBase(String focusPollUrl) {
        if (focusPollUrl == null) return null;
        int at = focusPollUrl.lastIndexOf("/focus-block");
        return at <= 0 ? null : focusPollUrl.substring(0, at);
    }

    /** How often the phone asks the server: often within work hours, rarely outside. */
    public static long pollIntervalMs(NudgeServerState state) {
        if (state != null && (!state.active || state.dayOff || !state.withinWorkHours)) {
            return 10 * NudgeTracker.MINUTE_MS;
        }
        return NudgeTracker.MINUTE_MS;
    }
}
