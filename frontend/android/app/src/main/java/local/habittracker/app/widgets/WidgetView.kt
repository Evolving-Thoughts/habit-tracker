package local.habittracker.app.widgets

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** What the widget Heute shows. */
sealed interface TodayView {
    data object SignedOut : TodayView

    /** Signed in, but the app has not handed over a day yet. */
    data object NoCopy : TodayView

    /** `stamp` names when the copy was taken, only once it is older. */
    data class Day(val rows: List<CopyRow>, val stamp: String?) : TodayView
}

/** What the widget Stoppuhr shows. */
sealed interface StopwatchView {
    data object SignedOut : StopwatchView

    data object None : StopwatchView

    data class Shown(val stopwatch: CopyStopwatch) : StopwatchView
}

object WidgetViews {
    /** A copy younger than this needs no time beside it. */
    const val FRESH_MS = 30 * 60 * 1000L

    private val clock = DateTimeFormatter.ofPattern("HH:mm")
    private val dayAndClock = DateTimeFormatter.ofPattern("dd.MM. HH:mm")

    fun today(signedIn: Boolean, copy: WidgetCopy?, queue: TickQueue, nowMs: Long, zone: ZoneId): TodayView {
        if (!signedIn) return TodayView.SignedOut
        if (copy == null) return TodayView.NoCopy
        val rows = copy.rows.map { row ->
            val tick = queue.tickFor(row.target)
            if (tick == null) row else row.copy(done = tick.on)
        }
        return TodayView.Day(rows, stamp(copy.takenAtMs, nowMs, zone))
    }

    fun stopwatch(signedIn: Boolean, copy: WidgetCopy?, queue: TickQueue, nowMs: Long): StopwatchView {
        if (!signedIn) return StopwatchView.SignedOut
        val stopwatch = copy?.stopwatch ?: return StopwatchView.None
        return StopwatchView.Shown(shownStopwatch(stopwatch, queue.tickFor(TickTarget.Stopwatch(stopwatch.timerId)), nowMs))
    }

    /** A pause or resume tapped before the copy knew it: frozen or counting on from the tap. */
    fun shownStopwatch(stopwatch: CopyStopwatch, tick: WidgetTick?, nowMs: Long): CopyStopwatch {
        if (tick == null || tick.on == stopwatch.running) return stopwatch
        val at = minOf(tick.tappedAtMs, nowMs)
        return stopwatch.copy(running = tick.on, elapsedMs = stopwatch.elapsedAt(at), atMs = at)
    }

    /** "Stand 14:05", "Stand gestern 21:14", "Stand 03.12. 21:14"; null while fresh. */
    fun stamp(takenAtMs: Long, nowMs: Long, zone: ZoneId): String? {
        val taken = Instant.ofEpochMilli(takenAtMs).atZone(zone)
        val today: LocalDate = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val sameDay = taken.toLocalDate() == today
        if (sameDay && nowMs - takenAtMs < FRESH_MS) return null
        return when {
            sameDay -> "Stand ${taken.format(clock)}"
            taken.toLocalDate() == today.minusDays(1) -> "Stand gestern ${taken.format(clock)}"
            else -> "Stand ${taken.format(dayAndClock)}"
        }
    }
}
