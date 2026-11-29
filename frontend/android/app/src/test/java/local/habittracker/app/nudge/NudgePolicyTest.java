package local.habittracker.app.nudge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class NudgePolicyTest {
    private static final long MINUTE = NudgeTracker.MINUTE_MS;
    private static final long T0 = 1_800_000_000_000L;

    private static NudgeServerState state(int worked, boolean active, boolean within, boolean dayOff, boolean running, long receivedAt) {
        return new NudgeServerState(active, within, dayOff, worked, running, null, "todo", 7, "Steuer sortieren", true, receivedAt);
    }

    private static NudgeServerState working(int worked, long receivedAt) {
        return state(worked, true, true, false, false, receivedAt);
    }

    @Test
    public void allowanceIsFiveMinutesBeforeAnyWork() {
        assertEquals(5 * MINUTE, NudgePolicy.allowanceMs(0));
    }

    @Test
    public void allowanceIsAFifthOfTheWorkBetweenFiveAndThirtyMinutes() {
        int[][] table = {
            // worked minutes, allowance minutes
            { 1, 5 },
            { 25, 5 },
            { 30, 6 },
            { 60, 12 },
            { 90, 18 },
            { 150, 30 },
            { 600, 30 },
        };
        for (int[] row : table) {
            assertEquals("worked " + row[0], row[1] * MINUTE, NudgePolicy.allowanceMs(row[0]));
        }
    }

    @Test
    public void escalatesFromTheAllowanceInStepsOfFiveAndRepeatsTheLastStage() {
        NudgeTracker tracker = new NudgeTracker();
        NudgeServerState fresh = working(60, T0);
        tracker.foreground(true, T0);
        // Allowance 12 minutes; then +5, +5, and stage 3 every 5 minutes.
        long[][] table = {
            // minutes in, expected stage (0: none)
            { 11, 0 },
            { 12, 1 },
            { 16, 0 },
            { 17, 2 },
            { 22, 3 },
            { 26, 0 },
            { 27, 3 },
            { 32, 3 },
        };
        for (long[] row : table) {
            long now = T0 + row[0] * MINUTE;
            NudgeServerState polled = working(60, now);
            int stage = NudgePolicy.step(tracker, polled, now, false);
            assertEquals("at minute " + row[0], row[1], stage);
            if (stage > 0) tracker.shown(now);
        }
        assertEquals(5, tracker.shownCount());
        assertEquals(0, NudgePolicy.step(tracker, fresh, T0 + 33 * MINUTE, false));
    }

    @Test
    public void aShortTripOutPausesTheClockAndThreeMinutesAwayStartOver() {
        NudgeTracker tracker = new NudgeTracker();
        tracker.foreground(true, T0);
        tracker.foreground(false, T0 + 3 * MINUTE);
        tracker.foreground(true, T0 + 5 * MINUTE);
        // 3 + 2 minutes distracted: under 2 minutes away keeps the 3.
        assertEquals(5 * MINUTE, tracker.distractedMs(T0 + 7 * MINUTE));
        assertEquals(1, NudgePolicy.step(tracker, working(0, T0 + 7 * MINUTE), T0 + 7 * MINUTE, false));
        tracker.shown(T0 + 7 * MINUTE);

        tracker.foreground(false, T0 + 8 * MINUTE);
        tracker.foreground(true, T0 + 11 * MINUTE);
        assertEquals(0, tracker.distractedMs(T0 + 11 * MINUTE));
        assertEquals(0, tracker.shownCount());
        assertEquals(0, NudgePolicy.step(tracker, working(0, T0 + 15 * MINUTE), T0 + 15 * MINUTE, false));
        assertEquals(1, NudgePolicy.step(tracker, working(0, T0 + 16 * MINUTE), T0 + 16 * MINUTE, false));
    }

    @Test
    public void noNudgeOutsideDistractingApps() {
        NudgeTracker tracker = new NudgeTracker();
        tracker.foreground(true, T0);
        tracker.foreground(false, T0 + 10 * MINUTE);
        assertEquals(0, NudgePolicy.step(tracker, working(0, T0 + 11 * MINUTE), T0 + 11 * MINUTE, false));
    }

    @Test
    public void actingStartsOver() {
        long now = T0 + 20 * MINUTE;
        NudgeServerState[] acted = {
            state(0, true, true, false, true, now), // a stopwatch runs somewhere
        };
        for (NudgeServerState answer : acted) {
            NudgeTracker tracker = new NudgeTracker();
            tracker.foreground(true, T0);
            assertEquals(0, NudgePolicy.step(tracker, answer, now, false));
            assertEquals(0, tracker.distractedMs(now));
        }
        NudgeTracker blocked = new NudgeTracker();
        blocked.foreground(true, T0);
        assertEquals(0, NudgePolicy.step(blocked, working(0, now), now, true));
        assertEquals(0, blocked.distractedMs(now));
    }

    @Test
    public void notNowStartsOverAndHoldsLongerThanAFreshAnswer() {
        long now = T0 + 20 * MINUTE;
        NudgeServerState[] notNow = {
            state(0, false, true, false, false, now), // off or no work hours
            state(0, true, false, false, false, now), // outside the work hours
            state(0, true, true, true, false, now), // Heute frei
            state(0, true, false, false, false, now - 10 * MINUTE), // polled ten minutes ago
        };
        for (NudgeServerState answer : notNow) {
            NudgeTracker tracker = new NudgeTracker();
            tracker.foreground(true, T0);
            assertEquals(NudgePolicy.Hold.NOT_NOW, NudgePolicy.hold(answer, now, false));
            assertEquals(0, NudgePolicy.step(tracker, answer, now, false));
            assertEquals(0, tracker.distractedMs(now));
        }
    }

    @Test
    public void anOldOrMissingAnswerWaitsAndKeepsTheClock() {
        long now = T0 + 20 * MINUTE;
        NudgeTracker tracker = new NudgeTracker();
        tracker.foreground(true, T0);
        assertEquals(0, NudgePolicy.step(tracker, null, now, false));
        assertEquals(0, NudgePolicy.step(tracker, working(0, now - 4 * MINUTE), now, false));
        assertEquals(20 * MINUTE, tracker.distractedMs(now));
        assertEquals(1, NudgePolicy.step(tracker, working(0, now), now, false));
    }

    @Test
    public void pollsEveryMinuteWithinTheWorkHoursAndEveryTenOutside() {
        assertEquals(MINUTE, NudgePolicy.pollIntervalMs(null));
        assertEquals(MINUTE, NudgePolicy.pollIntervalMs(working(0, T0)));
        assertEquals(10 * MINUTE, NudgePolicy.pollIntervalMs(state(0, true, false, false, false, T0)));
        assertEquals(10 * MINUTE, NudgePolicy.pollIntervalMs(state(0, true, true, true, false, T0)));
        assertEquals(10 * MINUTE, NudgePolicy.pollIntervalMs(state(0, false, true, false, false, T0)));
    }

    @Test
    public void apiBaseComesFromTheFocusBlockPollAddress() {
        assertEquals("https://plan.example/api", NudgePolicy.apiBase("https://plan.example/api/focus-block"));
        assertNull(NudgePolicy.apiBase(null));
        assertNull(NudgePolicy.apiBase("https://plan.example/api/other"));
    }
}
