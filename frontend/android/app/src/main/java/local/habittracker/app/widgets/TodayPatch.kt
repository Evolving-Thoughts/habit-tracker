package local.habittracker.app.widgets

import org.json.JSONObject

/** One quest or run of `GET /day-planner/today`, as far as the widget needs it. */
data class ServerRow(
    val target: TickTarget,
    val title: String,
    val time: String?,
    val status: String,
    val overdue: Boolean,
)

/** Heute as the server sends it, for a copy refreshed while the app is closed. */
data class ServerToday(val date: String, val rows: List<ServerRow>) {
    companion object {
        fun parse(json: JSONObject): ServerToday {
            val items = json.getJSONArray("items")
            val rows = (0 until items.length()).mapNotNull { index ->
                val item = items.getJSONObject(index)
                val target = when (item.optString("type")) {
                    "todo" -> TickTarget.Quest(item.getLong("todoId"))
                    "habit" -> if (item.isNull("occurrenceId")) null else TickTarget.Run(item.getLong("occurrenceId"))
                    else -> null
                } ?: return@mapNotNull null
                ServerRow(
                    target = target,
                    title = item.getString("title"),
                    time = if (item.isNull("timeOfDay")) null else item.getString("timeOfDay").ifEmpty { null },
                    status = item.getString("status"),
                    overdue = item.optBoolean("isOverdue", false),
                )
            }
            return ServerToday(json.getString("date"), rows)
        }
    }
}

/**
 * The copy brought up to date with the server while the page is away
 * (docs/phone-wake.md). Only the page knows Heute's full order (focus,
 * appointments, cues), so the rows keep the page's order: a row ticked
 * elsewhere moves to the done ones, a row gone or skipped leaves, and a
 * quest or run new today joins the open ones at their end. The page puts
 * everything in its exact place the next time it opens. On a new day the
 * server's order stands in until then.
 */
fun WidgetCopy.patchedWith(server: ServerToday, takenAtMs: Long): WidgetCopy {
    val byTarget = server.rows.filter { it.status != "skipped" }.associateBy { it.target }
    fun row(of: ServerRow) = CopyRow(of.target, of.title, of.time, of.status == "completed")

    if (server.date != date) {
        val fresh = server.rows.filter { it.status != "skipped" && !(it.overdue && it.status == "pending") }.map(::row)
        return copy(
            date = server.date,
            takenAtMs = takenAtMs,
            rows = (fresh.filterNot { it.done } + fresh.filter { it.done }).take(ROW_LIMIT),
        )
    }

    val known = rows.mapNotNull { mine -> byTarget[mine.target]?.let { mine to row(it) } }
    val stillOpen = known.filter { !it.second.done }.map { it.second }
    val wasDone = known.filter { it.first.done && it.second.done }.map { it.second }
    val nowDone = known.filter { !it.first.done && it.second.done }.map { it.second }
    val seen = rows.map { it.target }.toSet()
    val added = server.rows
        .filter { it.target !in seen && it.status == "pending" && !it.overdue }
        .map(::row)
    return copy(
        takenAtMs = takenAtMs,
        rows = (stillOpen + added + wasDone + nowDone).take(ROW_LIMIT),
    )
}

/** As frontend/src/utils/widget-copy.ts's WIDGET_ROW_LIMIT. */
private const val ROW_LIMIT = 30
