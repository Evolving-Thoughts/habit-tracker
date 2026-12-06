package local.habittracker.app.widgets

import android.webkit.CookieManager
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/**
 * A widget tap on the server, through the endpoints the app ticks with
 * (docs/timers-and-completion.md): a quest by its completion, a daily's
 * run by its status, the stopwatch by pause and resume. Each asks for a
 * state, not a toggle, so sending a tap twice counts once. Signed in with
 * the WebView's session cookie and the app's Origin, as the reminders and
 * nudges are. Blocking: run it off the main thread.
 */
object WidgetApi {
    private const val TIMEOUT_MS = 10_000

    fun send(config: WidgetConfig, tick: WidgetTick): SendOutcome = try {
        when (val target = tick.target) {
            is TickTarget.Quest ->
                request(config, "PATCH", "/todos/${target.todoId}", JSONObject().put("completed", tick.on)).first
            is TickTarget.Run ->
                request(
                    config,
                    "PATCH",
                    "/habit-occurrences/${target.occurrenceId}/status",
                    JSONObject().put("status", if (tick.on) "completed" else "pending"),
                ).first
            is TickTarget.Stopwatch -> {
                val action = if (tick.on) "resume" else "pause"
                val (outcome, body) = request(config, "POST", "/timers/${target.timerId}/$action", JSONObject())
                if (outcome is SendOutcome.Accepted && body != null) {
                    SendOutcome.Accepted(stopwatchAfter(JSONObject(body), System.currentTimeMillis()))
                } else {
                    outcome
                }
            }
        }
    } catch (error: Exception) {
        SendOutcome.Unreachable
    }

    /** The server's stopwatch now, with how the request went; null unless it was answered. */
    fun currentStopwatch(config: WidgetConfig): Pair<SendOutcome, StopwatchAfter?> = try {
        val (outcome, body) = request(config, "GET", "/timers/current", null)
        if (outcome is SendOutcome.Accepted && body != null) {
            outcome to stopwatchAfter(JSONObject(body), System.currentTimeMillis())
        } else {
            outcome to null
        }
    } catch (error: Exception) {
        SendOutcome.Unreachable to null
    }

    /** Heute as the server has it now, with how the request went; null unless it was answered. */
    fun today(config: WidgetConfig): Pair<SendOutcome, ServerToday?> = try {
        val (outcome, body) = request(config, "GET", "/day-planner/today", null)
        if (outcome is SendOutcome.Accepted && body != null) {
            outcome to ServerToday.parse(JSONObject(body))
        } else {
            outcome to null
        }
    } catch (error: Exception) {
        SendOutcome.Unreachable to null
    }

    /** `GET /timers/current`'s shape, on the phone's clock. */
    fun stopwatchAfter(json: JSONObject, receivedAtMs: Long): StopwatchAfter {
        val timer = json.optJSONObject("timer") ?: return StopwatchAfter.None
        return StopwatchAfter.Open(
            CopyStopwatch(
                timerId = timer.getString("id"),
                title = timer.getString("title"),
                running = timer.getString("state") == "running",
                elapsedMs = timer.getLong("elapsedMilliseconds"),
                // Worked as of the server's now, which is when the answer arrived, near enough.
                atMs = receivedAtMs,
            ),
        )
    }

    private fun request(config: WidgetConfig, method: String, path: String, body: JSONObject?): Pair<SendOutcome, String?> {
        val address = config.apiBase.trimEnd('/') + path
        val connection = URL(address).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.useCaches = false
            connection.requestMethod = method
            connection.doOutput = body != null
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("Content-Type", "application/json")
            // The server takes writes only from its own origin, as JSON.
            connection.setRequestProperty("Origin", config.origin)
            CookieManager.getInstance().getCookie(address)?.let { connection.setRequestProperty("Cookie", it) }
            if (body != null) connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val outcome = SendOutcome.ofStatus(connection.responseCode)
            val text = if (outcome is SendOutcome.Accepted && connection.responseCode != 204) {
                connection.inputStream.use { it.readBytes().toString(Charsets.UTF_8) }
            } else {
                null
            }
            return outcome to text
        } finally {
            connection.disconnect()
        }
    }
}
