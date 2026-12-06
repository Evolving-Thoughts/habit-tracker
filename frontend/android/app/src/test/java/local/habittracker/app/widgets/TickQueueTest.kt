package local.habittracker.app.widgets

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TickQueueTest {
    private val quest = TickTarget.Quest(7)
    private val run = TickTarget.Run(3)

    @Test
    fun aTapWaitsAndIsShownAtOnce() {
        val queue = TickQueue().tap("anna", quest, on = true, copyValue = false, nowMs = 100)
        val tick = queue.tickFor(quest)!!
        assertEquals(TickPhase.Waiting, tick.phase)
        assertTrue(tick.on)
    }

    @Test
    fun aSentTapStaysUntilALaterCopyKnowsIt() {
        var queue = TickQueue().tap("anna", quest, true, false, 100)
        val (sending, tick) = queue.beginNext("anna")!!
        assertEquals(TickPhase.Sending, sending.tickFor(quest)!!.phase)
        queue = sending.settle(tick.seq, SendOutcome.Accepted(), nowMs = 200)
        assertEquals(TickPhase.Sent(200), queue.tickFor(quest)!!.phase)
        assertTrue("a copy from before the send keeps it", queue.withCopyTakenAt(150).tickFor(quest) != null)
        assertNull(queue.withCopyTakenAt(250).tickFor(quest))
    }

    @Test
    fun aRefusedTapIsTakenBackSilently() {
        val (sending, tick) = TickQueue().tap("anna", quest, true, false, 100).beginNext("anna")!!
        val queue = sending.settle(tick.seq, SendOutcome.Refused, 200)
        assertNull(queue.tickFor(quest))
    }

    @Test
    fun withoutAnAnswerTheTapWaitsAgain() {
        val (sending, tick) = TickQueue().tap("anna", quest, true, false, 100).beginNext("anna")!!
        val queue = sending.settle(tick.seq, SendOutcome.Unreachable, 200)
        assertEquals(TickPhase.Waiting, queue.tickFor(quest)!!.phase)
        assertTrue(queue.hasWaiting())
    }

    @Test
    fun signedOutEmptiesTheQueue() {
        val queue = TickQueue().tap("anna", quest, true, false, 100).tap("anna", run, true, false, 101)
        val (sending, tick) = queue.beginNext("anna")!!
        assertTrue(sending.settle(tick.seq, SendOutcome.SignedOut, 200).ticks.isEmpty())
    }

    @Test
    fun aDoubleTapBeforeSendingCancelsOut() {
        val queue = TickQueue()
            .tap("anna", quest, true, false, 100)
            .tap("anna", quest, false, false, 101)
        assertTrue(queue.ticks.isEmpty())
        assertNull(queue.beginNext("anna"))
    }

    @Test
    fun twoTapsOnTheSameTargetKeepOnlyTheLast() {
        val queue = TickQueue()
            .tap("anna", quest, true, false, 100)
            .tap("anna", quest, true, false, 101)
        assertEquals(1, queue.ticks.size)
        assertEquals(1, generateSequence(queue) { it.beginNext("anna")?.first }.drop(1).count())
    }

    @Test
    fun anAnswerToASupersededTapChangesNothing() {
        val (sending, first) = TickQueue().tap("anna", quest, true, false, 100).beginNext("anna")!!
        val retapped = sending.tap("anna", quest, false, false, 150)
        val settled = retapped.settle(first.seq, SendOutcome.Accepted(), 200)
        val tick = settled.tickFor(quest)!!
        assertEquals(TickPhase.Waiting, tick.phase)
        assertFalse("the later tap still goes out", tick.on)
    }

    @Test
    fun aTapWhileTheFirstIsOnItsWayIsSentToo() {
        val (sending, _) = TickQueue().tap("anna", quest, true, false, 100).beginNext("anna")!!
        // Ticked off and opened again: the server may have the first already.
        val queue = sending.tap("anna", quest, false, false, 150)
        assertEquals(1, queue.ticks.size)
        assertTrue(queue.hasWaiting())
    }

    @Test
    fun onlyTheSignedInPersonsTapsAreSent() {
        val queue = TickQueue().tap("bert", quest, true, false, 100)
        assertNull(queue.beginNext("anna"))
    }

    @Test
    fun aTapOnItsWayWhenTheProcessDiedGoesAgain() {
        val (sending, _) = TickQueue().tap("anna", quest, true, false, 100).beginNext("anna")!!
        assertEquals(TickPhase.Waiting, sending.recover().tickFor(quest)!!.phase)
    }

    @Test
    fun theQueueSurvivesBeingStored() {
        val (sending, tick) = TickQueue().tap("anna", quest, true, false, 100).tap("anna", run, false, true, 101).beginNext("anna")!!
        val queue = sending.settle(tick.seq, SendOutcome.Accepted(), 300)
        assertEquals(queue, TickQueue.parse(queue.toJson().toString()))
        assertEquals(TickQueue(), TickQueue.parse("kaputt"))
    }

    @Test
    fun statusCodesMapToOutcomes() {
        assertEquals(SendOutcome.Accepted(), SendOutcome.ofStatus(200))
        assertEquals(SendOutcome.Accepted(), SendOutcome.ofStatus(204))
        assertEquals(SendOutcome.SignedOut, SendOutcome.ofStatus(401))
        assertEquals(SendOutcome.Refused, SendOutcome.ofStatus(404))
        assertEquals(SendOutcome.Refused, SendOutcome.ofStatus(409))
        assertEquals(SendOutcome.Unreachable, SendOutcome.ofStatus(503))
        assertEquals(SendOutcome.Unreachable, SendOutcome.ofStatus(429))
    }
}
