package local.habittracker.app.widgets

/** Where the widgets talk to the server, handed over by the page while someone is signed in. */
data class WidgetConfig(val account: String, val apiBase: String, val origin: String)

/** Everything the widgets keep, for one account at most. */
data class WidgetState(val config: WidgetConfig?, val copy: WidgetCopy?, val queue: TickQueue) {
    /** Signed in as `config`: a different account starts with nothing. */
    fun configured(next: WidgetConfig): WidgetState =
        if (config?.account == next.account) copy(config = next) else WidgetState(next, null, TickQueue())

    /** A copy the page handed over; one of another account is ignored. */
    fun withCopy(next: WidgetCopy): WidgetState {
        if (config == null || next.account != config.account) return this
        return copy(copy = next, queue = queue.withCopyTakenAt(next.takenAtMs))
    }

    /**
     * The server's word on the stopwatch after a widget's pause or resume:
     * the copy takes it, and the sent tap is in it now. A later tap still
     * waiting stays.
     */
    fun withStopwatch(target: TickTarget.Stopwatch, after: StopwatchAfter): WidgetState {
        val current = copy ?: return this
        val stopwatch = (after as? StopwatchAfter.Open)?.stopwatch
        return copy(
            copy = current.copy(stopwatch = stopwatch),
            queue = queue.copy(ticks = queue.ticks.filterNot { it.target == target && it.phase is TickPhase.Sent }),
        )
    }

    /**
     * The server's stopwatch as `GET /timers/current` gave it, after a refused
     * tap or a tick that may have stopped it: the copy takes it as it is.
     */
    fun withCurrentStopwatch(after: StopwatchAfter): WidgetState {
        val current = copy ?: return this
        return copy(copy = current.copy(stopwatch = (after as? StopwatchAfter.Open)?.stopwatch))
    }

    companion object {
        val SIGNED_OUT = WidgetState(null, null, TickQueue())
    }
}
