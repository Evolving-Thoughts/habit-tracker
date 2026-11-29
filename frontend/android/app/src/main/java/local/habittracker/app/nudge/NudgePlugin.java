package local.habittracker.app.nudge;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * The web layer's way to the nudges (frontend/src/native/nudge-plugin.ts):
 * the notification permission they need, and the event `dayOff` when
 * „Heute frei“ on a nudge opened the app, so the page asks its question.
 */
@CapacitorPlugin(
    name = "Nudges",
    permissions = { @Permission(alias = NudgePlugin.NOTIFICATIONS, strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class NudgePlugin extends Plugin {
    static final String NOTIFICATIONS = "notifications";
    private static final String DAY_OFF = "dayOff";

    @Override
    public void load() {
        // Opened from a nudge while the app was not running.
        takeDayOff(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        takeDayOff(intent);
    }

    private void takeDayOff(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(NudgeNotifier.EXTRA_DAY_OFF, false)) return;
        intent.removeExtra(NudgeNotifier.EXTRA_DAY_OFF);
        NudgeNotifier.cancel(getContext());
        // Kept until the page listens: it may still be loading.
        notifyListeners(DAY_OFF, new JSObject(), true);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("notificationsGranted", NudgeNotifier.allowed(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && !NudgeNotifier.allowed(getContext())) {
            requestPermissionForAlias(NOTIFICATIONS, call, "onNotificationPermission");
            return;
        }
        onNotificationPermission(call);
    }

    @PermissionCallback
    private void onNotificationPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", NudgeNotifier.allowed(getContext()));
        call.resolve(result);
    }
}
