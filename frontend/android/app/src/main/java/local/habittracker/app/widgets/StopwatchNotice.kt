package local.habittracker.app.widgets

import java.util.Locale

/** What the notification "Laufende Stoppuhr" shows (docs/widgets.md). */
sealed interface StopwatchNotice {
    data object Hidden : StopwatchNotice

    /** Counting: `startedAtMs` is the phone's time at which it would have read 0:00. */
    data class Running(val timerId: String, val title: String, val startedAtMs: Long) : StopwatchNotice

    /** Standing still at exactly the stored time, as text, never a chronometer. */
    data class Paused(val timerId: String, val title: String, val elapsedMs: Long) : StopwatchNotice {
        val clock: String get() = StopwatchNotices.clock(elapsedMs)
    }
}

object StopwatchNotices {
    /** The copy's stopwatch, with a pause or resume tapped but not yet sent already in it. */
    fun of(state: WidgetState, nowMs: Long): StopwatchNotice {
        val config = state.config ?: return StopwatchNotice.Hidden
        val copy = state.copy?.takeIf { it.account == config.account } ?: return StopwatchNotice.Hidden
        val stored = copy.stopwatch ?: return StopwatchNotice.Hidden
        val shown = WidgetViews.shownStopwatch(stored, state.queue.tickFor(TickTarget.Stopwatch(stored.timerId)), nowMs)
        return if (shown.running) {
            StopwatchNotice.Running(shown.timerId, shown.title, nowMs - shown.elapsedAt(nowMs))
        } else {
            StopwatchNotice.Paused(shown.timerId, shown.title, shown.elapsedMs)
        }
    }

    /**
     * Whether the copy's stopwatch may be wrong after this answer, so the
     * worker asks `GET /timers/current`: a refused pause or resume (ended
     * elsewhere, or another one runs), and any answered tick on a quest or
     * run while a stopwatch is in the copy (completing its target stops it).
     * An accepted pause or resume brings the stopwatch along.
     */
    fun asksServerAfter(target: TickTarget, outcome: SendOutcome, copyHasStopwatch: Boolean): Boolean = when {
        outcome != SendOutcome.Refused && outcome !is SendOutcome.Accepted -> false
        target is TickTarget.Stopwatch -> outcome == SendOutcome.Refused
        else -> copyHasStopwatch
    }

    /** As Android's chronometer writes it: "06:55", "1:02:03". Whole seconds, cut, not rounded. */
    fun clock(elapsedMs: Long): String {
        val seconds = maxOf(0L, elapsedMs) / 1000
        val hours = seconds / 3600
        val minutes = seconds / 60 % 60
        val rest = seconds % 60
        return if (hours > 0) String.format(Locale.ROOT, "%d:%02d:%02d", hours, minutes, rest) else String.format(Locale.ROOT, "%02d:%02d", minutes, rest)
    }
}
