package local.habittracker.app.reminders;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.Test;

public class ReminderPolicyTest {
    private static final long MINUTE = ReminderPolicy.MINUTE_MS;
    private static final long T0 = 1_800_000_000_000L;

    private static Reminder reminder(String key, long dueAt, long expiresAt) {
        return new Reminder(key, "work-start", dueAt, expiresAt, "Titel", "Text", "/heute");
    }

    private static final Reminder SOON = reminder("timer:a:1", T0 + 10 * MINUTE, T0 + 20 * MINUTE);
    private static final Reminder LATER = reminder("day-best:2026-11-23", T0 + 60 * MINUTE, T0 + 120 * MINUTE);
    private static final List<Reminder> PLAN = Arrays.asList(SOON, LATER);
    private static final Set<String> NONE = Collections.emptySet();

    @Test
    public void nothingIsDueBeforeItsTime() {
        assertTrue(ReminderPolicy.due(PLAN, NONE, T0).isEmpty());
        assertEquals(SOON.dueAtMs, ReminderPolicy.nextDueAt(PLAN, NONE, T0));
    }

    @Test
    public void aReminderIsDueWithinItsWindowAndAMomentEarly() {
        assertEquals(Collections.singletonList(SOON), ReminderPolicy.due(PLAN, NONE, SOON.dueAtMs - 1_000));
        assertEquals(Collections.singletonList(SOON), ReminderPolicy.due(PLAN, NONE, T0 + 15 * MINUTE));
        assertEquals(LATER.dueAtMs, ReminderPolicy.nextDueAt(PLAN, NONE, SOON.dueAtMs));
    }

    @Test
    public void anExpiredReminderIsNotCaughtUp() {
        assertTrue(ReminderPolicy.due(PLAN, NONE, SOON.expiresAtMs).isEmpty());
    }

    @Test
    public void aShownReminderNeverShowsAgain() {
        Set<String> shown = new HashSet<>(Collections.singletonList(SOON.key));
        assertTrue(ReminderPolicy.due(PLAN, shown, T0 + 15 * MINUTE).isEmpty());
        assertEquals(LATER.dueAtMs, ReminderPolicy.nextDueAt(PLAN, shown, T0));
    }

    @Test
    public void aRaisedSollHasANewKeyAndShowsAgain() {
        Set<String> shown = new HashSet<>(Collections.singletonList(SOON.key));
        Reminder raised = reminder("timer:a:2", T0 + 30 * MINUTE, T0 + 40 * MINUTE);
        assertEquals(
            Collections.singletonList(raised),
            ReminderPolicy.due(Collections.singletonList(raised), shown, T0 + 30 * MINUTE)
        );
    }

    @Test
    public void nothingAheadMeansNoAlarm() {
        assertEquals(-1, ReminderPolicy.nextDueAt(PLAN, NONE, LATER.dueAtMs));
        assertEquals(-1, ReminderPolicy.nextDueAt(Collections.<Reminder>emptyList(), NONE, T0));
    }

    @Test
    public void serverTimesMoveToThePhoneClock() {
        // The phone runs 30 seconds ahead of the server.
        assertEquals(T0 + 30_000, ReminderPolicy.onPhoneClock(T0, T0 - 60_000, T0 - 30_000));
    }

    @Test
    public void shownKeysAreForgottenADayAfterTheirReminderExpired() {
        assertFalse(ReminderPolicy.forgettable(T0, T0 + ReminderPolicy.KEEP_SHOWN_MS));
        assertTrue(ReminderPolicy.forgettable(T0, T0 + ReminderPolicy.KEEP_SHOWN_MS + 1));
    }
}
