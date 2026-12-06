package local.habittracker.app.widgets

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class TodayPatchTest {
    private fun row(target: TickTarget, title: String, done: Boolean = false, time: String? = null) =
        CopyRow(target, title, time, done)

    /** As the page handed it over: its order, the focus first. */
    private val page = WidgetCopy(
        account = "anna",
        date = "2026-12-06",
        takenAtMs = 1_000,
        rows = listOf(
            row(TickTarget.Quest(2), "Steuer"),
            row(TickTarget.Run(5), "Laufen", time = "07:30"),
            row(TickTarget.Quest(9), "Weg damit"),
            row(TickTarget.Quest(1), "Erledigt", done = true),
        ),
        stopwatch = null,
    )

    private fun server(date: String, vararg items: String) =
        ServerToday.parse(JSONObject("""{ "date": "$date", "items": [${items.joinToString(",")}] }"""))

    private fun todo(id: Int, title: String, status: String = "pending", overdue: Boolean = false) =
        """{ "type": "todo", "todoId": $id, "title": "$title", "status": "$status", "timeOfDay": null, "isOverdue": $overdue }"""

    private fun run(id: Int?, title: String, status: String = "pending", time: String? = null) =
        """{ "type": "habit", "occurrenceId": ${id ?: "null"}, "title": "$title", "status": "$status", "timeOfDay": ${time?.let { "\"$it\"" } ?: "null"}, "isOverdue": false }"""

    @Test
    fun keepsThePagesOrderAndMovesWhatWasTickedElsewhere() {
        val patched = page.patchedWith(
            server(
                "2026-12-06",
                run(5, "Laufen", "completed", "07:30"),
                todo(2, "Steuer erledigen"),
                todo(1, "Erledigt", "completed"),
                todo(4, "Neu am PC"),
                todo(8, "Von gestern", overdue = true),
                run(null, "Nur Vorschau"),
            ),
            takenAtMs = 2_000,
        )
        assertEquals(
            listOf(
                row(TickTarget.Quest(2), "Steuer erledigen"),
                row(TickTarget.Quest(4), "Neu am PC"),
                row(TickTarget.Quest(1), "Erledigt", done = true),
                row(TickTarget.Run(5), "Laufen", done = true, time = "07:30"),
            ),
            patched.rows,
        )
        assertEquals(2_000L, patched.takenAtMs)
    }

    @Test
    fun dropsWhatWasSkippedOrDeleted() {
        val patched = page.patchedWith(
            server("2026-12-06", todo(2, "Steuer"), run(5, "Laufen", "skipped")),
            takenAtMs = 2_000,
        )
        assertEquals(listOf(TickTarget.Quest(2)), patched.rows.map { it.target })
    }

    @Test
    fun onANewDayTakesTheServersOrderUntilThePageOpens() {
        val patched = page.patchedWith(
            server("2026-12-07", todo(3, "Fertig", "completed"), todo(8, "Von gestern", overdue = true), run(6, "Lesen")),
            takenAtMs = 2_000,
        )
        assertEquals("2026-12-07", patched.date)
        assertEquals(listOf(TickTarget.Run(6), TickTarget.Quest(3)), patched.rows.map { it.target })
    }
}
