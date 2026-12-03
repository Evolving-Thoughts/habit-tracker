package local.habittracker.app.reminders;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * What the phone keeps about the reminders, in SharedPreferences: where to
 * ask (the page hands it over when signed in), the last plan as a fallback
 * when the server cannot be reached, and the keys already shown. Signing
 * out or another account forgets all of it, so nothing of one person
 * reaches the next.
 */
final class ReminderStore {
    private static final String PREFS = "reminders";
    private static final String KEY_URL = "scheduleUrl";
    private static final String KEY_ACCOUNT = "account";
    private static final String KEY_PLAN = "plan";
    private static final String KEY_SHOWN = "shown";
    private static final String KEY_ASKED = "permissionAsked";

    private ReminderStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String scheduleUrl(Context context) {
        return prefs(context).getString(KEY_URL, null);
    }

    /** Signed in as `account`; a different account starts with nothing. */
    static void configure(Context context, String scheduleUrl, String account) {
        SharedPreferences prefs = prefs(context);
        boolean same = account != null && account.equals(prefs.getString(KEY_ACCOUNT, null));
        SharedPreferences.Editor editor = prefs.edit().putString(KEY_URL, scheduleUrl).putString(KEY_ACCOUNT, account);
        if (!same) editor.remove(KEY_PLAN).remove(KEY_SHOWN);
        editor.apply();
    }

    /** Signed out: forget the person, keep only whether Android asked already. */
    static void clear(Context context) {
        prefs(context).edit().remove(KEY_URL).remove(KEY_ACCOUNT).remove(KEY_PLAN).remove(KEY_SHOWN).apply();
    }

    static void savePlan(Context context, List<Reminder> plan) {
        JSONArray array = new JSONArray();
        try {
            for (Reminder reminder : plan) {
                array.put(
                    new JSONObject()
                        .put("key", reminder.key)
                        .put("kind", reminder.kind)
                        .put("dueAt", reminder.dueAtMs)
                        .put("expiresAt", reminder.expiresAtMs)
                        .put("title", reminder.title)
                        .put("body", reminder.body)
                        .put("open", reminder.open)
                );
            }
        } catch (Exception ignored) {
            return;
        }
        prefs(context).edit().putString(KEY_PLAN, array.toString()).apply();
    }

    static List<Reminder> plan(Context context) {
        List<Reminder> plan = new ArrayList<>();
        String stored = prefs(context).getString(KEY_PLAN, null);
        if (stored == null) return plan;
        try {
            JSONArray array = new JSONArray(stored);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                plan.add(
                    new Reminder(
                        item.getString("key"),
                        item.getString("kind"),
                        item.getLong("dueAt"),
                        item.getLong("expiresAt"),
                        item.getString("title"),
                        item.getString("body"),
                        item.getString("open")
                    )
                );
            }
        } catch (Exception ignored) {
            plan.clear();
        }
        return plan;
    }

    /** The keys shown, those long expired forgotten. Stored as "expiresAt|key". */
    static Set<String> shown(Context context, long now) {
        Set<String> keys = new HashSet<>();
        Set<String> kept = new HashSet<>();
        for (String entry : prefs(context).getStringSet(KEY_SHOWN, new HashSet<String>())) {
            int bar = entry.indexOf('|');
            if (bar < 0) continue;
            long expiresAt;
            try {
                expiresAt = Long.parseLong(entry.substring(0, bar));
            } catch (NumberFormatException error) {
                continue;
            }
            if (ReminderPolicy.forgettable(expiresAt, now)) continue;
            kept.add(entry);
            keys.add(entry.substring(bar + 1));
        }
        prefs(context).edit().putStringSet(KEY_SHOWN, kept).apply();
        return keys;
    }

    static void markShown(Context context, Reminder reminder) {
        Set<String> entries = new HashSet<>(prefs(context).getStringSet(KEY_SHOWN, new HashSet<String>()));
        entries.add(reminder.expiresAtMs + "|" + reminder.key);
        prefs(context).edit().putStringSet(KEY_SHOWN, entries).commit();
    }

    static boolean permissionAsked(Context context) {
        return prefs(context).getBoolean(KEY_ASKED, false);
    }

    static void markPermissionAsked(Context context) {
        prefs(context).edit().putBoolean(KEY_ASKED, true).apply();
    }
}
