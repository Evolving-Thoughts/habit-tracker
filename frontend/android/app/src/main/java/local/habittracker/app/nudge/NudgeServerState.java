package local.habittracker.app.nudge;

/**
 * The server's answer to GET /api/nudges/state as this phone keeps it, with
 * the moment it arrived. Never which apps run: the server does not know.
 * Plain data without Android types, for the JVM tests of NudgePolicy.
 */
public final class NudgeServerState {
    /** An answer older than this is not trusted for a nudge. */
    public static final long STALE_MS = 3 * NudgeTracker.MINUTE_MS;

    public final boolean active;
    public final boolean withinWorkHours;
    public final boolean dayOff;
    public final int workedMinutes;
    public final boolean stopwatchRunning;
    /** The open stopwatch, which a start from a nudge replaces; null without one. */
    public final String openTimerId;
    /** "todo" or "occurrence"; null when the day has no focus card. */
    public final String focusKind;
    public final long focusId;
    public final String focusTitle;
    public final boolean firstNudgeShown;
    public final long receivedAtMs;

    public NudgeServerState(
        boolean active,
        boolean withinWorkHours,
        boolean dayOff,
        int workedMinutes,
        boolean stopwatchRunning,
        String openTimerId,
        String focusKind,
        long focusId,
        String focusTitle,
        boolean firstNudgeShown,
        long receivedAtMs
    ) {
        this.active = active;
        this.withinWorkHours = withinWorkHours;
        this.dayOff = dayOff;
        this.workedMinutes = workedMinutes;
        this.stopwatchRunning = stopwatchRunning;
        this.openTimerId = openTimerId;
        this.focusKind = focusKind;
        this.focusId = focusId;
        this.focusTitle = focusTitle;
        this.firstNudgeShown = firstNudgeShown;
        this.receivedAtMs = receivedAtMs;
    }

    public boolean hasFocus() {
        return focusKind != null;
    }

    public boolean isFresh(long nowMs) {
        return nowMs - receivedAtMs < STALE_MS && nowMs >= receivedAtMs;
    }

    /** The same answer after an action on this phone, until the next poll. */
    public NudgeServerState with(boolean stopwatchRunning, boolean active, boolean dayOff, boolean firstNudgeShown) {
        return new NudgeServerState(
            active,
            withinWorkHours,
            dayOff,
            workedMinutes,
            stopwatchRunning,
            openTimerId,
            focusKind,
            focusId,
            focusTitle,
            firstNudgeShown,
            receivedAtMs
        );
    }
}
