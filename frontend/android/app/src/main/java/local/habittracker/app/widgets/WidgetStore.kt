package local.habittracker.app.widgets

import android.content.Context

/**
 * The widgets' SharedPreferences. Every change reads, transforms and writes
 * under one lock, so a tap and the worker never lose each other's change.
 */
object WidgetStore {
    private const val PREFS = "widgets"
    private const val KEY_ACCOUNT = "account"
    private const val KEY_API = "apiBase"
    private const val KEY_ORIGIN = "origin"
    private const val KEY_COPY = "copy"
    private const val KEY_QUEUE = "queue"

    private val lock = Any()

    fun read(context: Context): WidgetState = synchronized(lock) { load(context) }

    fun edit(context: Context, change: (WidgetState) -> WidgetState): WidgetState = synchronized(lock) {
        val next = change(load(context))
        save(context, next)
        next
    }

    private fun load(context: Context): WidgetState {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val account = prefs.getString(KEY_ACCOUNT, null)
        val api = prefs.getString(KEY_API, null)
        val origin = prefs.getString(KEY_ORIGIN, null)
        if (account == null || api == null || origin == null) return WidgetState.SIGNED_OUT
        val copy = WidgetCopy.parse(prefs.getString(KEY_COPY, null))?.takeIf { it.account == account }
        val queue = TickQueue.parse(prefs.getString(KEY_QUEUE, null))
        return WidgetState(WidgetConfig(account, api, origin), copy, queue.copy(ticks = queue.ticks.filter { it.account == account }))
    }

    private fun save(context: Context, state: WidgetState) {
        val editor = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear()
        val config = state.config
        if (config != null) {
            editor.putString(KEY_ACCOUNT, config.account).putString(KEY_API, config.apiBase).putString(KEY_ORIGIN, config.origin)
            state.copy?.let { editor.putString(KEY_COPY, it.toJson().toString()) }
            editor.putString(KEY_QUEUE, state.queue.toJson().toString())
        }
        editor.commit()
    }
}
