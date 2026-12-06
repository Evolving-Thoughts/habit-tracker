package local.habittracker.app.reminders;

import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * GET /api/reminders/schedule with the WebView's session cookie, as the
 * Fokus-Sperre and the nudges ask. Blocking: run it off the main thread.
 */
final class ReminderApi {
    private static final int TIMEOUT_MS = 10_000;

    /** Signed out (or the session expired): the phone forgets the person. */
    static final List<Reminder> SIGNED_OUT = new ArrayList<>();

    private ReminderApi() {}

    /**
     * Today's plan on this phone's clock; SIGNED_OUT for 401; null without
     * an answer (offline, the server down).
     */
    static List<Reminder> schedule(String address) {
        if (address == null) return null;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(address).openConnection();
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            String cookie = CookieManager.getInstance().getCookie(address);
            if (cookie != null) connection.setRequestProperty("Cookie", cookie);
            int status = connection.getResponseCode();
            if (status == 401) return SIGNED_OUT;
            if (status != 200) return null;
            return parse(new JSONObject(read(connection)), System.currentTimeMillis());
        } catch (Exception error) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static List<Reminder> parse(JSONObject json, long receivedAt) throws Exception {
        long serverNow = instant(json.getString("serverNow"));
        JSONArray items = json.getJSONArray("reminders");
        List<Reminder> plan = new ArrayList<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            plan.add(
                new Reminder(
                    item.getString("key"),
                    item.getString("kind"),
                    ReminderPolicy.onPhoneClock(instant(item.getString("dueAt")), serverNow, receivedAt),
                    ReminderPolicy.onPhoneClock(instant(item.getString("expiresAt")), serverNow, receivedAt),
                    item.getString("title"),
                    item.getString("body"),
                    item.getString("open")
                )
            );
        }
        return plan;
    }

    private static long instant(String text) {
        return Instant.parse(text).toEpochMilli();
    }

    private static String read(HttpURLConnection connection) throws Exception {
        try (InputStream in = connection.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            int count;
            while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
