package local.habittracker.app.widgets

import java.time.ZoneId
import java.time.ZonedDateTime
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetStateTest {
    private val berlin = ZoneId.of("Europe/Berlin")
    private val anna = WidgetConfig("anna", "https://app.example/api", "https://app.example")

    /** What frontend/src/utils/widget-copy.ts hands over. */
    private val page = """
        {
          "account": "anna",
          "date": "2026-12-04",
          "takenAt": 1000,
          "rows": [
            { "key": "quest:7", "title": "Steuer", "time": null, "done": false },
            { "key": "run:3", "title": "Laufen", "time": "07:30", "done": true },
            { "key": "event:9", "title": "Unbekannt", "time": null, "done": false }
          ],
          "stopwatch": { "id": "t-1", "title": "Steuer", "state": "running", "elapsedMs": 60000, "at": 1000 }
        }
    """.trimIndent()

    private fun copy() = WidgetCopy.parse(page)!!

    @Test
    fun readsTheCopyThePageHandsOver() {
        val copy = copy()
        assertEquals("anna", copy.account)
        assertEquals(listOf(TickTarget.Quest(7), TickTarget.Run(3)), copy.rows.map { it.target })
        assertNull(copy.rows[0].time)
        assertEquals("07:30", copy.rows[1].time)
        assertTrue(copy.rows[1].done)
        assertEquals(CopyStopwatch("t-1", "Steuer", true, 60_000, 1000), copy.stopwatch)
        assertEquals(copy, WidgetCopy.parse(copy.toJson().toString()))
    }

    @Test
    fun aBrokenCopyIsNone() {
        assertNull(WidgetCopy.parse("{}"))
        assertNull(WidgetCopy.parse("nicht json"))
        assertNull(WidgetCopy.parse(null as String?))
        val withoutStopwatch = WidgetCopy.parse(JSONObject(page).put("stopwatch", JSONObject.NULL))!!
        assertNull(withoutStopwatch.stopwatch)
    }

    @Test
    fun anotherAccountStartsWithNothing() {
        val state = WidgetState.SIGNED_OUT.configured(anna).withCopy(copy())
            .let { it.copy(queue = it.queue.tap("anna", TickTarget.Quest(7), true, false, 2000)) }
        assertTrue(state.configured(anna.copy(apiBase = "https://neu.example/api")).copy != null)
        val bert = state.configured(WidgetConfig("bert", anna.apiBase, anna.origin))
        assertNull(bert.copy)
        assertTrue(bert.queue.ticks.isEmpty())
    }

    @Test
    fun aCopyOfSomeoneElseIsIgnored() {
        val state = WidgetState.SIGNED_OUT.configured(WidgetConfig("bert", anna.apiBase, anna.origin)).withCopy(copy())
        assertNull(state.copy)
        assertNull(WidgetState.SIGNED_OUT.withCopy(copy()).copy)
    }

    @Test
    fun signedOutShowsOnlyTheWayIn() {
        assertEquals(TodayView.SignedOut, WidgetViews.today(false, copy(), TickQueue(), 0, berlin))
        assertEquals(StopwatchView.SignedOut, WidgetViews.stopwatch(false, copy(), TickQueue(), 0))
        assertEquals(TodayView.NoCopy, WidgetViews.today(true, null, TickQueue(), 0, berlin))
        assertEquals(StopwatchView.None, WidgetViews.stopwatch(true, null, TickQueue(), 0))
    }

    @Test
    fun aWaitingTapShowsOverTheCopy() {
        val queue = TickQueue().tap("anna", TickTarget.Quest(7), true, false, 2000)
        val view = WidgetViews.today(true, copy(), queue, 2000, berlin) as TodayView.Day
        assertTrue(view.rows[0].done)
        assertTrue(view.rows[1].done)
    }

    @Test
    fun aPauseTappedOfflineFreezesTheTime() {
        val stopwatch = copy().stopwatch!!
        val queue = TickQueue().tap("anna", TickTarget.Stopwatch("t-1"), false, true, 31_000)
        val shown = (WidgetViews.stopwatch(true, copy(), queue, 90_000) as StopwatchView.Shown).stopwatch
        assertFalse(shown.running)
        assertEquals(90_000, shown.elapsedAt(500_000))
        assertEquals(stopwatch.elapsedAt(31_000), shown.elapsedMs)
    }

    @Test
    fun theServersStopwatchReplacesTheSentPause() {
        val target = TickTarget.Stopwatch("t-1")
        var state = WidgetState.SIGNED_OUT.configured(anna).withCopy(copy())
        state = state.copy(queue = state.queue.tap("anna", target, false, true, 2000))
        val (sending, tick) = state.queue.beginNext("anna")!!
        val paused = CopyStopwatch("t-1", "Steuer", false, 61_000, 3000)
        state = state.copy(queue = sending.settle(tick.seq, SendOutcome.Accepted(StopwatchAfter.Open(paused)), 3000))
            .withStopwatch(target, StopwatchAfter.Open(paused))
        assertEquals(paused, state.copy!!.stopwatch)
        assertTrue(state.queue.ticks.isEmpty())
        assertNull(state.withStopwatch(target, StopwatchAfter.None).copy!!.stopwatch)
    }

    @Test
    fun theTimeOfTheCopyShowsOnlyOnceItIsOlder() {
        fun at(day: Int, hour: Int, minute: Int) = ZonedDateTime.of(2026, 12, day, hour, minute, 0, 0, berlin).toInstant().toEpochMilli()
        val taken = at(4, 14, 5)
        assertNull(WidgetViews.stamp(taken, at(4, 14, 30), berlin))
        assertEquals("Stand 14:05", WidgetViews.stamp(taken, at(4, 15, 0), berlin))
        assertEquals("Stand gestern 14:05", WidgetViews.stamp(taken, at(5, 8, 0), berlin))
        assertEquals("Stand 04.12. 14:05", WidgetViews.stamp(taken, at(7, 8, 0), berlin))
    }
}
