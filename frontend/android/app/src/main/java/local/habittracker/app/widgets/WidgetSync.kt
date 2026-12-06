package local.habittracker.app.widgets

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.state.updateAppWidgetState
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking

/**
 * The one way in for the widgets and the stopwatch notification
 * (docs/widgets.md): the page hands over who is signed in and the copy of
 * Heute, a tap goes into the queue and shows at once, the worker sends the
 * queue once there is a network.
 */
object WidgetSync {
    private const val QUEUE_WORK = "widget-queue"

    /** Bumped on every change, so a running widget session draws again. */
    internal val VERSION = longPreferencesKey("version")

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun configure(context: Context, config: WidgetConfig?) {
        val app = context.applicationContext
        if (config == null) {
            WorkManager.getInstance(app).cancelUniqueWork(QUEUE_WORK)
            WidgetStore.edit(app) { WidgetState.SIGNED_OUT }
        } else {
            val state = WidgetStore.edit(app) { it.configured(config) }
            if (state.queue.hasWaiting()) enqueue(app)
        }
        redraw(app)
    }

    fun takeCopy(context: Context, copy: WidgetCopy) {
        val app = context.applicationContext
        WidgetStore.edit(app) { it.withCopy(copy) }
        redraw(app)
    }

    /** A tap in a widget or the notification: `on` is done (or the stopwatch running). */
    suspend fun tap(context: Context, target: TickTarget, on: Boolean) {
        val app = context.applicationContext
        val state = WidgetStore.edit(app) { state ->
            val config = state.config ?: return@edit state
            state.copy(queue = state.queue.tap(config.account, target, on, state.copy?.valueOf(target), System.currentTimeMillis()))
        }
        redrawNow(app)
        if (state.queue.hasWaiting()) enqueue(app)
    }

    /**
     * Asks the server for the stopwatch, for a stopwatch changed elsewhere
     * while the app is closed (ReminderSync's pass). Blocking.
     */
    @JvmStatic
    fun refreshStopwatch(context: Context) {
        val app = context.applicationContext
        val config = WidgetStore.read(app).config ?: return
        if (applyCurrentStopwatch(app, config)) redraw(app)
    }

    /**
     * Brings the stopwatch notification and the widgets up to date with the
     * server while the app is closed: a phone woken because something
     * changed elsewhere (docs/phone-wake.md). Blocking, and drawn before it
     * returns, since a woken process may end soon after.
     */
    @JvmStatic
    fun refreshFromServer(context: Context) {
        val app = context.applicationContext
        val config = WidgetStore.read(app).config ?: return
        applyCurrentStopwatch(app, config)
        val askedAt = System.currentTimeMillis()
        val (outcome, today) = WidgetApi.today(config)
        WidgetStore.edit(app) { state ->
            val copy = state.copy
            when {
                state.config?.account != config.account -> state
                outcome == SendOutcome.SignedOut -> WidgetState.SIGNED_OUT
                // The page handed over a copy meanwhile: it knows better.
                today == null || copy == null || copy.takenAtMs > askedAt -> state
                else -> state.withCopy(copy.patchedWith(today, askedAt))
            }
        }
        runBlocking { redrawNow(app) }
    }

    /** False when nothing changed: the server could not be asked. */
    private fun applyCurrentStopwatch(context: Context, config: WidgetConfig): Boolean {
        val (outcome, after) = WidgetApi.currentStopwatch(config)
        WidgetStore.edit(context) { state ->
            when {
                state.config?.account != config.account -> state
                outcome == SendOutcome.SignedOut -> WidgetState.SIGNED_OUT
                after != null -> state.withCurrentStopwatch(after)
                else -> state
            }
        }
        return outcome == SendOutcome.SignedOut || after != null
    }

    private fun enqueue(context: Context) {
        val request = OneTimeWorkRequestBuilder<QueueWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(QUEUE_WORK, ExistingWorkPolicy.APPEND_OR_REPLACE, request)
    }

    fun redraw(context: Context) {
        val app = context.applicationContext
        scope.launch { redrawNow(app) }
    }

    suspend fun redrawNow(context: Context) {
        StopwatchNotifier.show(context, StopwatchNotices.of(WidgetStore.read(context), System.currentTimeMillis()))
        val widget = TodayWidget()
        for (id in GlanceAppWidgetManager(context).getGlanceIds(TodayWidget::class.java)) {
            updateAppWidgetState(context, id) { it[VERSION] = (it[VERSION] ?: 0L) + 1 }
            widget.update(context, id)
        }
    }

    /**
     * Sends the queue in tap order, one after another; WorkManager runs one
     * at a time (unique work), so nothing is sent twice side by side.
     */
    class QueueWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
        override suspend fun doWork(): Result {
            val app = applicationContext
            WidgetStore.edit(app) { it.copy(queue = it.queue.recover()) }
            while (true) {
                var sending: Pair<WidgetConfig, WidgetTick>? = null
                WidgetStore.edit(app) { state ->
                    val config = state.config ?: return@edit state
                    val (queue, tick) = state.queue.beginNext(config.account) ?: return@edit state
                    sending = config to tick
                    state.copy(queue = queue)
                }
                val (config, tick) = sending ?: break
                val outcome = WidgetApi.send(config, tick)
                if (outcome == SendOutcome.SignedOut) {
                    WidgetStore.edit(app) { state -> if (state.config?.account == config.account) WidgetState.SIGNED_OUT else state }
                    redrawNow(app)
                    return Result.success()
                }
                val settled = WidgetStore.edit(app) { state ->
                    if (state.config?.account != config.account) return@edit state
                    val settled = state.copy(queue = state.queue.settle(tick.seq, outcome, System.currentTimeMillis()))
                    val target = tick.target
                    val after = (outcome as? SendOutcome.Accepted)?.stopwatchAfter
                    if (target is TickTarget.Stopwatch && after != null) settled.withStopwatch(target, after) else settled
                }
                if (StopwatchNotices.asksServerAfter(tick.target, outcome, settled.copy?.stopwatch != null)) {
                    applyCurrentStopwatch(app, config)
                }
                redrawNow(app)
                if (outcome == SendOutcome.Unreachable) return Result.retry()
            }
            return Result.success()
        }
    }
}
