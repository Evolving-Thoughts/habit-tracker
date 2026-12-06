package local.habittracker.app.wake

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import local.habittracker.app.reminders.ReminderSync
import local.habittracker.app.widgets.WidgetSync

/**
 * The server's "changed" (docs/phone-wake.md): something of the person
 * changed on another device while this app is closed. The phone asks with
 * its own session, as the 15-minute pass does, and draws what it shows
 * outside the app: the reminders, the stopwatch notification, the widgets.
 * Firebase gives this about 20 seconds on its own thread, enough for three
 * requests with their 10-second timeouts in practice.
 */
class WakeMessagingService : FirebaseMessagingService() {
    override fun onMessageReceived(message: RemoteMessage) {
        if (message.data["type"] != "changed") return
        val reminders = CountDownLatch(1)
        ReminderSync.request(this) { reminders.countDown() }
        WidgetSync.refreshFromServer(this)
        reminders.await(PASS_WAIT_S, TimeUnit.SECONDS)
    }

    override fun onNewToken(token: String) {
        WakePlugin.tokenChanged(token)
    }

    private companion object {
        const val PASS_WAIT_S = 12L
    }
}
