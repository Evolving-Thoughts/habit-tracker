package local.habittracker.app.widgets

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StopwatchNoticeTest {
    private val anna = WidgetConfig("anna", "https://app.example/api", "https://app.example")
    private val target = TickTarget.Stopwatch("t-1")

    private fun state(stopwatch: CopyStopwatch?) =
        WidgetState.SIGNED_OUT.configured(anna).withCopy(WidgetCopy("anna", "2026-12-05", 1000, emptyList(), stopwatch))

    @Test
    fun aRunningStopwatchCountsFromWhereItWouldHaveReadZero() {
        val notice = StopwatchNotices.of(state(CopyStopwatch("t-1", "Steuer", true, 60_000, 1000)), 31_000)
        assertEquals(StopwatchNotice.Running("t-1", "Steuer", 31_000 - 90_000), notice)
    }

    @Test
    fun aPausedStopwatchShowsExactlyTheStoredTimeAndStaysStill() {
        val paused = state(CopyStopwatch("t-9", "Geschirr", false, 415_742, 1000))
        val early = StopwatchNotices.of(paused, 2000)
        val late = StopwatchNotices.of(paused, 9_000_000)
        assertEquals(StopwatchNotice.Paused("t-9", "Geschirr", 415_742), early)
        assertEquals(early, late)
        assertEquals("06:55", (early as StopwatchNotice.Paused).clock)
    }

    @Test
    fun noStopwatchNoCopyOrSignedOutHidesIt() {
        assertEquals(StopwatchNotice.Hidden, StopwatchNotices.of(state(null), 0))
        assertEquals(StopwatchNotice.Hidden, StopwatchNotices.of(WidgetState.SIGNED_OUT.configured(anna), 0))
        assertEquals(StopwatchNotice.Hidden, StopwatchNotices.of(WidgetState.SIGNED_OUT, 0))
        val running = state(CopyStopwatch("t-1", "Steuer", true, 0, 0))
        assertEquals(StopwatchNotice.Hidden, StopwatchNotices.of(running.configured(WidgetConfig("bert", anna.apiBase, anna.origin)), 0))
    }

    @Test
    fun aPauseTappedShowsAtOnceFrozenAtTheTap() {
        var running = state(CopyStopwatch("t-1", "Steuer", true, 60_000, 1000))
        running = running.copy(queue = running.queue.tap("anna", target, false, true, 31_000))
        val notice = StopwatchNotices.of(running, 90_000)
        assertEquals(StopwatchNotice.Paused("t-1", "Steuer", 90_000), notice)
        assertEquals(notice, StopwatchNotices.of(running, 500_000))
    }

    @Test
    fun aResumeTappedCountsOnFromTheTap() {
        var paused = state(CopyStopwatch("t-1", "Steuer", false, 60_000, 1000))
        paused = paused.copy(queue = paused.queue.tap("anna", target, true, false, 40_000))
        assertEquals(StopwatchNotice.Running("t-1", "Steuer", 40_000 - 60_000), StopwatchNotices.of(paused, 50_000))
    }

    @Test
    fun aRefusedResumeFallsBackToTheServersStopwatch() {
        var paused = state(CopyStopwatch("t-1", "Steuer", false, 60_000, 1000))
        paused = paused.copy(queue = paused.queue.tap("anna", target, true, false, 40_000))
        val (sending, tick) = paused.queue.beginNext("anna")!!
        val refused = paused.copy(queue = sending.settle(tick.seq, SendOutcome.Refused, 41_000))
        assertTrue(StopwatchNotices.asksServerAfter(target, SendOutcome.Refused, true))
        assertEquals(StopwatchNotice.Paused("t-1", "Steuer", 60_000), StopwatchNotices.of(refused, 42_000))
        val ended = refused.withCurrentStopwatch(StopwatchAfter.None)
        assertEquals(StopwatchNotice.Hidden, StopwatchNotices.of(ended, 42_000))
        val other = CopyStopwatch("t-2", "Anderes", true, 5_000, 42_000)
        assertEquals(StopwatchNotice.Running("t-2", "Anderes", 37_000), StopwatchNotices.of(refused.withCurrentStopwatch(StopwatchAfter.Open(other)), 42_000))
    }

    @Test
    fun theWorkerAsksTheServerOnlyWhenTheStopwatchMayHaveChanged() {
        val quest = TickTarget.Quest(9)
        assertTrue(StopwatchNotices.asksServerAfter(quest, SendOutcome.Accepted(), true))
        assertTrue(StopwatchNotices.asksServerAfter(quest, SendOutcome.Refused, true))
        assertFalse(StopwatchNotices.asksServerAfter(quest, SendOutcome.Accepted(), false))
        assertFalse(StopwatchNotices.asksServerAfter(target, SendOutcome.Accepted(StopwatchAfter.None), true))
        assertFalse(StopwatchNotices.asksServerAfter(target, SendOutcome.Unreachable, true))
        assertFalse(StopwatchNotices.asksServerAfter(quest, SendOutcome.SignedOut, true))
    }

    @Test
    fun theClockIsWrittenAsAndroidsChronometerWritesIt() {
        assertEquals("00:00", StopwatchNotices.clock(-5))
        assertEquals("00:59", StopwatchNotices.clock(59_999))
        assertEquals("59:59", StopwatchNotices.clock(3_599_000))
        assertEquals("1:02:03", StopwatchNotices.clock(3_723_000))
    }
}
