package local.habittracker.app.reminders;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * What the phone does with the server's plan (docs/native-notifications.md),
 * plain Java with JVM tests: which reminders show now and when to wake for
 * the next one. The server decides whether a reminder is wanted; the phone
 * only keeps time and remembers what it showed.
 */
final class ReminderPolicy {
    static final long MINUTE_MS = 60_000L;
    /** The plan is asked for again this often while the phone is awake. */
    static final long REFRESH_MS = 15 * MINUTE_MS;
    /** An alarm may fire a moment before the server's time; it counts as due. */
    static final long EARLY_MS = 2_000L;
    /** Shown keys are forgotten a day after their reminder expired. */
    static final long KEEP_SHOWN_MS = 24 * 60 * MINUTE_MS;

    private ReminderPolicy() {}

    /** Due now and not shown yet, in the plan's order. */
    static List<Reminder> due(List<Reminder> plan, Set<String> shown, long now) {
        List<Reminder> result = new ArrayList<>();
        for (Reminder reminder : plan) {
            if (shown.contains(reminder.key)) continue;
            if (reminder.dueAtMs <= now + EARLY_MS && now < reminder.expiresAtMs) result.add(reminder);
        }
        return result;
    }

    /** The moment the next reminder not shown yet is due; -1 when none is ahead. */
    static long nextDueAt(List<Reminder> plan, Set<String> shown, long now) {
        long next = -1;
        for (Reminder reminder : plan) {
            if (shown.contains(reminder.key) || reminder.dueAtMs <= now + EARLY_MS) continue;
            if (next == -1 || reminder.dueAtMs < next) next = reminder.dueAtMs;
        }
        return next;
    }

    /**
     * The server's times on this phone's clock: `serverNow` arrived at
     * `receivedAt`, so a phone running ahead shifts every time forward.
     */
    static long onPhoneClock(long serverTime, long serverNow, long receivedAt) {
        return serverTime + (receivedAt - serverNow);
    }

    /** Whether a key shown for a reminder expiring at `expiresAt` may be forgotten. */
    static boolean forgettable(long expiresAt, long now) {
        return expiresAt + KEEP_SHOWN_MS < now;
    }
}
