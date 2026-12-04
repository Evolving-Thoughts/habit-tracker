package local.habittracker.app.widgets

import org.json.JSONArray
import org.json.JSONObject

/** What a widget tap changes on the server: a quest, a daily's run, or the stopwatch. */
sealed interface TickTarget {
    val key: String

    data class Quest(val todoId: Long) : TickTarget {
        override val key get() = "quest:$todoId"
    }

    data class Run(val occurrenceId: Long) : TickTarget {
        override val key get() = "run:$occurrenceId"
    }

    data class Stopwatch(val timerId: String) : TickTarget {
        override val key get() = "stopwatch:$timerId"
    }

    companion object {
        fun parse(key: String): TickTarget? {
            val kind = key.substringBefore(':', "")
            val id = key.substringAfter(':', "")
            if (id.isEmpty()) return null
            return when (kind) {
                "quest" -> id.toLongOrNull()?.let(::Quest)
                "run" -> id.toLongOrNull()?.let(::Run)
                "stopwatch" -> Stopwatch(id)
                else -> null
            }
        }
    }
}

data class CopyRow(
    val target: TickTarget,
    val title: String,
    /** HH:mm of an appointment or timed daily; null with only the day. */
    val time: String?,
    val done: Boolean,
)

/** The stopwatch as the copy knew it: `elapsedMs` worked as of `atMs` (phone clock). */
data class CopyStopwatch(
    val timerId: String,
    val title: String,
    val running: Boolean,
    val elapsedMs: Long,
    val atMs: Long,
) {
    fun elapsedAt(nowMs: Long): Long = elapsedMs + if (running) maxOf(0L, nowMs - atMs) else 0L
}

/**
 * Heute as the app last saw it (frontend/src/utils/widget-copy.ts): the
 * day's quests and runs in its order, and the stopwatch. Taken at
 * `takenAtMs` on the phone's clock; one account only.
 */
data class WidgetCopy(
    val account: String,
    val date: String,
    val takenAtMs: Long,
    val rows: List<CopyRow>,
    val stopwatch: CopyStopwatch?,
) {
    fun valueOf(target: TickTarget): Boolean? = when (target) {
        is TickTarget.Stopwatch -> stopwatch?.takeIf { it.timerId == target.timerId }?.running
        else -> rows.firstOrNull { it.target == target }?.done
    }

    companion object {
        /** The copy as the page hands it over; null when it is not one. */
        fun parse(json: JSONObject): WidgetCopy? = try {
            val rows = json.getJSONArray("rows")
            WidgetCopy(
                account = json.getString("account"),
                date = json.getString("date"),
                takenAtMs = json.getLong("takenAt"),
                rows = (0 until rows.length()).mapNotNull { row(rows.getJSONObject(it)) },
                stopwatch = json.optJSONObject("stopwatch")?.let(::stopwatch),
            )
        } catch (error: Exception) {
            null
        }

        fun parse(text: String?): WidgetCopy? =
            if (text == null) null else try { parse(JSONObject(text)) } catch (error: Exception) { null }

        private fun row(json: JSONObject): CopyRow? {
            val target = TickTarget.parse(json.getString("key")) ?: return null
            if (target is TickTarget.Stopwatch) return null
            return CopyRow(
                target = target,
                title = json.getString("title"),
                time = if (json.isNull("time")) null else json.optString("time").ifEmpty { null },
                done = json.getBoolean("done"),
            )
        }

        fun stopwatch(json: JSONObject): CopyStopwatch = CopyStopwatch(
            timerId = json.getString("id"),
            title = json.getString("title"),
            running = json.getString("state") == "running",
            elapsedMs = json.getLong("elapsedMs"),
            atMs = json.getLong("at"),
        )
    }

    fun toJson(): JSONObject = JSONObject()
        .put("account", account)
        .put("date", date)
        .put("takenAt", takenAtMs)
        .put(
            "rows",
            JSONArray().also { array ->
                rows.forEach {
                    array.put(
                        JSONObject()
                            .put("key", it.target.key)
                            .put("title", it.title)
                            .put("time", it.time ?: JSONObject.NULL)
                            .put("done", it.done),
                    )
                }
            },
        )
        .put("stopwatch", stopwatch?.let(::stopwatchJson) ?: JSONObject.NULL)
}

fun stopwatchJson(stopwatch: CopyStopwatch): JSONObject = JSONObject()
    .put("id", stopwatch.timerId)
    .put("title", stopwatch.title)
    .put("state", if (stopwatch.running) "running" else "paused")
    .put("elapsedMs", stopwatch.elapsedMs)
    .put("at", stopwatch.atMs)
