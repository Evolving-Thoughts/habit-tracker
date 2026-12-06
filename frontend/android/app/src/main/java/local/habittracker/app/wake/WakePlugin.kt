package local.habittracker.app.wake

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import java.lang.ref.WeakReference

/**
 * The page's way to this phone's FCM token (frontend/src/native/wake-plugin.ts,
 * docs/phone-wake.md): the page hands it to the server with its session.
 * Without google-services.json there is no Firebase and no token; the
 * phone then keeps its 15-minute pass.
 */
@CapacitorPlugin(name = "Wake")
class WakePlugin : Plugin() {
    override fun load() {
        current = WeakReference(this)
    }

    @PluginMethod
    fun token(call: PluginCall) {
        if (FirebaseApp.getApps(context).isEmpty()) {
            call.resolve(JSObject().put("token", null))
            return
        }
        FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
            val token = if (task.isSuccessful) task.result else null
            call.resolve(JSObject().put("token", token))
        }
    }

    companion object {
        private var current = WeakReference<WakePlugin>(null)

        /** Firebase renewed the token: the page, if open, hands the new one over. */
        fun tokenChanged(token: String) {
            current.get()?.notifyListeners("token", JSObject().put("token", token))
        }
    }
}
