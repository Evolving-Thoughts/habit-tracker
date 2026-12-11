package local.habittracker.app.reminders;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class ReminderNotifierTest {
    @Test
    public void everyKindIsAReminderSoDoNotDisturbHoldsItBack() {
        for (String kind : ReminderNotifier.KINDS) {
            assertEquals(kind, "reminder", ReminderNotifier.categoryOf(kind));
        }
    }

    @Test
    public void theSollIsNoAlarm() {
        assertEquals("reminder", ReminderNotifier.categoryOf("timer"));
    }
}
