package local.habittracker.app.nudge;

import android.content.Context;
import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import local.habittracker.app.focus.FocusBlockStore;
import org.json.JSONObject;

/**
 * The nudges' requests to the app's own server, signed in the way the
 * Fokus-Sperre's are (FocusBlockSync): the WebView's session cookie, and
 * for writes the app's Origin with JSON. The addresses come from what the
 * page handed the Fokus-Sperre (FocusBlockStore), so nothing works before
 * the app was opened signed in once. Blocking calls: run them off the main
 * thread. Nothing about the apps in use is ever sent.
 */
final class NudgeApi {
    private static final int TIMEOUT_MS = 10_000;

    private NudgeApi() {}

    /** GET /api/nudges/state; null without an answer. */
    static NudgeServerState state(Context context) {
        String base = NudgePolicy.apiBase(FocusBlockStore.pollUrl(context));
        if (base == null) return null;
        HttpURLConnection connection = null;
        try {
            connection = open(base + "/nudges/state");
            if (connection.getResponseCode() != 200) return null;
            return parse(new JSONObject(read(connection)), System.currentTimeMillis());
        } catch (Exception error) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /**
     * POST /api/timers on the focus quest, with a Soll when `targetMinutes`
     * is above 0, replacing the open (paused) stopwatch if there is one.
     */
    static boolean startStopwatch(Context context, String kind, long targetId, int targetMinutes, String replaceTimerId) {
        try {
            JSONObject body = new JSONObject().put("kind", kind).put("targetId", targetId);
            if (targetMinutes > 0) body.put("targetMinutes", targetMinutes);
            if (replaceTimerId != null) body.put("replaceTimerId", replaceTimerId);
            int status = post(context, "/timers", body);
            return status == 200 || status == 201;
        } catch (Exception error) {
            return false;
        }
    }

    /** POST /api/focus-block: a block for the running stopwatch ("Sperre starten"). */
    static boolean startBlock(Context context) {
        try {
            int status = post(context, "/focus-block", new JSONObject());
            // 409 NO_ACTIVE_TIMER cannot happen right after a start; an open block stays.
            return status == 200 || status == 201;
        } catch (Exception error) {
            return false;
        }
    }

    static boolean markFirstShown(Context context) {
        return postEmpty(context, "/nudges/first-shown");
    }

    static boolean switchOff(Context context) {
        return postEmpty(context, "/nudges/off");
    }

    private static boolean postEmpty(Context context, String path) {
        try {
            return post(context, path, new JSONObject()) == 200;
        } catch (Exception error) {
            return false;
        }
    }

    private static int post(Context context, String path, JSONObject body) throws Exception {
        String base = NudgePolicy.apiBase(FocusBlockStore.pollUrl(context));
        String origin = FocusBlockStore.origin(context);
        if (base == null || origin == null) return -1;
        HttpURLConnection connection = null;
        try {
            connection = open(base + path);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            // The server takes writes only from its own origin, as JSON.
            connection.setRequestProperty("Origin", origin);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            return connection.getResponseCode();
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    static NudgeServerState parse(JSONObject json, long receivedAtMs) {
        JSONObject focus = json.optJSONObject("focus");
        return new NudgeServerState(
            json.optBoolean("active", false),
            json.optBoolean("withinWorkHours", false),
            json.optBoolean("dayOff", false),
            json.optInt("workedMinutes", 0),
            json.optBoolean("stopwatchRunning", false),
            json.isNull("openTimerId") ? null : json.optString("openTimerId", null),
            focus == null ? null : focus.optString("kind", null),
            focus == null ? 0 : focus.optLong("id", 0),
            focus == null ? "" : focus.optString("title", ""),
            json.optBoolean("firstNudgeShown", true),
            receivedAtMs
        );
    }

    private static HttpURLConnection open(String address) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(TIMEOUT_MS);
        connection.setReadTimeout(TIMEOUT_MS);
        connection.setUseCaches(false);
        connection.setRequestProperty("Accept", "application/json");
        // The page's session cookie, as the WebView keeps it.
        String cookie = CookieManager.getInstance().getCookie(address);
        if (cookie != null) connection.setRequestProperty("Cookie", cookie);
        return connection;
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
