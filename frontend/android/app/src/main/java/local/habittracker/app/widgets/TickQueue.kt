package local.habittracker.app.widgets

import org.json.JSONArray
import org.json.JSONObject

/**
 * Where a widget tap stands (docs/widgets.md › Abhaken). The widget shows
 * it at once in every phase; a refused tap leaves the queue, which is how
 * the widget takes it back without a word.
 */
sealed interface TickPhase {
    /** Shown, not sent yet: offline, or the worker has not come round. */
    data object Waiting : TickPhase

    /** On its way to the server. */
    data object Sending : TickPhase

    /** The server took it; kept until a copy taken later knows it too. */
    data class Sent(val atMs: Long) : TickPhase
}

/**
 * One tap: `on` is what the person wants (done, or the stopwatch running).
 * `seq` tells a later tap on the same target from this one, so an answer
 * to a superseded tap changes nothing.
 */
data class WidgetTick(
    val seq: Long,
    val account: String,
    val target: TickTarget,
    val on: Boolean,
    val tappedAtMs: Long,
    val phase: TickPhase,
)

/** The server's answer to one tap. */
sealed interface SendOutcome {
    /** Taken; a stopwatch tap also says what the stopwatch is now. */
    data class Accepted(val stopwatchAfter: StopwatchAfter? = null) : SendOutcome

    /** Refused for good (gone, not allowed any more): the widget takes it back. */
    data object Refused : SendOutcome

    /** No answer, or one to try again later. */
    data object Unreachable : SendOutcome

    /** The session ended: the phone forgets the person. */
    data object SignedOut : SendOutcome

    companion object {
        fun ofStatus(status: Int): SendOutcome = when (status) {
            200, 201, 204 -> Accepted()
            401 -> SignedOut
            400, 403, 404, 409, 410, 422 -> Refused
            else -> Unreachable
        }
    }
}

sealed interface StopwatchAfter {
    data class Open(val stopwatch: CopyStopwatch) : StopwatchAfter

    /** Ended elsewhere meanwhile. */
    data object None : StopwatchAfter
}

/**
 * The taps not yet in a copy, one per target at most, in tap order. Every
 * change is a pure function returning the next queue.
 */
data class TickQueue(val ticks: List<WidgetTick> = emptyList(), val nextSeq: Long = 1) {

    fun tickFor(target: TickTarget): WidgetTick? = ticks.firstOrNull { it.target == target }

    /**
     * A tap asking for `on`. It replaces an earlier tap on the same target;
     * when that one was never sent and this one asks for what the copy
     * already says, the two cancel out and nothing goes to the server.
     */
    fun tap(account: String, target: TickTarget, on: Boolean, copyValue: Boolean?, nowMs: Long): TickQueue {
        val earlier = tickFor(target)
        val rest = ticks.filter { it.target != target }
        if (earlier?.phase == TickPhase.Waiting && on == copyValue) return copy(ticks = rest)
        val tick = WidgetTick(nextSeq, account, target, on, nowMs, TickPhase.Waiting)
        return TickQueue(rest + tick, nextSeq + 1)
    }

    /** The next tap of `account` to send, marked Sending; taps of anyone else are dropped. */
    fun beginNext(account: String): Pair<TickQueue, WidgetTick>? {
        val own = ticks.filter { it.account == account }
        val next = own.firstOrNull { it.phase == TickPhase.Waiting } ?: return null
        val sending = next.copy(phase = TickPhase.Sending)
        return copy(ticks = own.map { if (it.seq == next.seq) sending else it }) to sending
    }

    /** The answer for tap `seq`; nothing when a later tap replaced it meanwhile. */
    fun settle(seq: Long, outcome: SendOutcome, nowMs: Long): TickQueue {
        val tick = ticks.firstOrNull { it.seq == seq } ?: return this
        if (tick.phase != TickPhase.Sending) return this
        return when (outcome) {
            is SendOutcome.Accepted -> replace(tick.copy(phase = TickPhase.Sent(nowMs)))
            SendOutcome.Refused -> copy(ticks = ticks - tick)
            SendOutcome.Unreachable -> replace(tick.copy(phase = TickPhase.Waiting))
            SendOutcome.SignedOut -> TickQueue(nextSeq = nextSeq)
        }
    }

    /** After the process died mid-send: whatever was on its way goes again (the endpoints are idempotent). */
    fun recover(): TickQueue = copy(ticks = ticks.map { if (it.phase == TickPhase.Sending) it.copy(phase = TickPhase.Waiting) else it })

    /** A new copy: taps the server took before it was taken are in it now. */
    fun withCopyTakenAt(takenAtMs: Long): TickQueue =
        copy(ticks = ticks.filterNot { val phase = it.phase; phase is TickPhase.Sent && phase.atMs < takenAtMs })

    fun hasWaiting(): Boolean = ticks.any { it.phase == TickPhase.Waiting }

    private fun replace(tick: WidgetTick) = copy(ticks = ticks.map { if (it.seq == tick.seq) tick else it })

    fun toJson(): JSONObject = JSONObject()
        .put("nextSeq", nextSeq)
        .put(
            "ticks",
            JSONArray().also { array ->
                ticks.forEach { tick ->
                    val phase = tick.phase
                    array.put(
                        JSONObject()
                            .put("seq", tick.seq)
                            .put("account", tick.account)
                            .put("target", tick.target.key)
                            .put("on", tick.on)
                            .put("tappedAt", tick.tappedAtMs)
                            .put(
                                "phase",
                                when (phase) {
                                    TickPhase.Waiting -> "waiting"
                                    TickPhase.Sending -> "sending"
                                    is TickPhase.Sent -> "sent"
                                },
                            )
                            .put("sentAt", if (phase is TickPhase.Sent) phase.atMs else 0L),
                    )
                }
            },
        )

    companion object {
        fun parse(text: String?): TickQueue {
            if (text == null) return TickQueue()
            return try {
                val json = JSONObject(text)
                val array = json.getJSONArray("ticks")
                val ticks = (0 until array.length()).mapNotNull { index ->
                    val item = array.getJSONObject(index)
                    val target = TickTarget.parse(item.getString("target")) ?: return@mapNotNull null
                    val phase = when (item.getString("phase")) {
                        "waiting" -> TickPhase.Waiting
                        "sending" -> TickPhase.Sending
                        "sent" -> TickPhase.Sent(item.getLong("sentAt"))
                        else -> return@mapNotNull null
                    }
                    WidgetTick(
                        item.getLong("seq"),
                        item.getString("account"),
                        target,
                        item.getBoolean("on"),
                        item.getLong("tappedAt"),
                        phase,
                    )
                }
                TickQueue(ticks, json.getLong("nextSeq"))
            } catch (error: Exception) {
                TickQueue()
            }
        }
    }
}
