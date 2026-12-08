package local.habittracker.app.widgets

import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The page's way to the widgets (frontend/src/native/widget-plugin.ts,
 * docs/widgets.md): who is signed in and where the server is (nothing when
 * signed out: the widgets forget all), the copy of Heute after every sync,
 * and the event `open` when a widget or shortcut opened the app.
 */
@CapacitorPlugin(name = "Widgets")
class WidgetPlugin : Plugin() {
    override fun load() {
        takeOpen(activity.intent)
        WidgetPreviews.publish(context)
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        takeOpen(intent)
    }

    private fun takeOpen(intent: Intent?) {
        val place = intent?.getStringExtra(WidgetOpen.EXTRA) ?: return
        intent.removeExtra(WidgetOpen.EXTRA)
        // Kept until the page listens: it may still be loading, or nobody is signed in yet.
        notifyListeners("open", JSObject().put("place", place), true)
    }

    @PluginMethod
    fun configure(call: PluginCall) {
        val account = call.getString("account")
        val apiBase = call.getString("apiBase")
        val origin = call.getString("origin")
        WidgetSync.configure(
            context,
            if (account == null || apiBase == null || origin == null) null else WidgetConfig(account, apiBase, origin),
        )
        call.resolve()
    }

    @PluginMethod
    fun update(call: PluginCall) {
        val copy = call.getObject("copy")?.let { WidgetCopy.parse(it) }
        if (copy == null) {
            call.reject("Keine Kopie von Heute.")
            return
        }
        WidgetSync.takeCopy(context, copy)
        call.resolve()
    }
}
