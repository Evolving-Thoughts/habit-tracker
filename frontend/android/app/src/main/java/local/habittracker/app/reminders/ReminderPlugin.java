package local.habittracker.app.reminders;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import local.habittracker.app.widgets.WidgetSync;

/**
 * The web layer's way to the phone's reminders
 * (frontend/src/native/reminder-plugin.ts, docs/native-notifications.md):
 * where to ask for the plan (null when signed out), a fresh pass after a
 * change, the notification permission with Android's own question, the
 * ways into Android's settings, and the event `open` when a tapped
 * reminder opened the app.
 */
@CapacitorPlugin(
    name = "Reminders",
    permissions = { @Permission(alias = ReminderPlugin.NOTIFICATIONS, strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class ReminderPlugin extends Plugin {
    static final String NOTIFICATIONS = "notifications";
    private static final String OPEN = "open";
    static volatile boolean inForeground = false;

    @Override
    public void load() {
        // Opened from a reminder while the app was not running.
        takeOpen(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        takeOpen(intent);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        inForeground = true;
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        inForeground = false;
    }

    private void takeOpen(Intent intent) {
        if (intent == null) return;
        String path = intent.getStringExtra(ReminderNotifier.EXTRA_OPEN);
        if (path == null) return;
        intent.removeExtra(ReminderNotifier.EXTRA_OPEN);
        JSObject data = new JSObject();
        data.put("path", path);
        // Kept until the page listens: it may still be loading.
        notifyListeners(OPEN, data, true);
    }

    /** `scheduleUrl` and `account` when signed in; neither when signed out. */
    @PluginMethod
    public void configure(PluginCall call) {
        String url = call.getString("scheduleUrl");
        String account = call.getString("account");
        if (url == null || account == null) {
            ReminderSync.forget(getContext());
        } else {
            ReminderStore.configure(getContext(), url, account);
            ReminderSync.request(getContext(), null);
        }
        call.resolve();
    }

    /** A pass now, after something changed; resolves once it is done. */
    @PluginMethod
    public void refresh(PluginCall call) {
        ReminderSync.request(getContext(), call::resolve);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && "prompt".equals(notifications())) {
            ReminderStore.markPermissionAsked(getContext());
            requestPermissionForAlias(NOTIFICATIONS, call, "onNotificationPermission");
            return;
        }
        call.resolve(status());
    }

    @PermissionCallback
    private void onNotificationPermission(PluginCall call) {
        if (ReminderNotifier.allowed(getContext())) {
            ReminderSync.request(getContext(), null);
            WidgetSync.INSTANCE.redraw(getContext());
        }
        call.resolve(status());
    }

    /** Android's page of this app's notifications. */
    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    /** Android's page „Wecker und Erinnerungen“ for this app (Android 12 and newer). */
    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM)
                .setData(Uri.parse("package:" + getContext().getPackageName()))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }

    private JSObject status() {
        JSObject result = new JSObject();
        result.put("notifications", notifications());
        result.put("exactAlarms", ReminderSync.exactAllowed(getContext()));
        return result;
    }

    /**
     * granted; prompt (Android may still ask: never asked, or refused once);
     * denied (blocked: only Android's settings can allow it).
     */
    private String notifications() {
        if (ReminderNotifier.allowed(getContext())) return "granted";
        if (Build.VERSION.SDK_INT < 33) return "denied";
        if (!ReminderStore.permissionAsked(getContext())) return "prompt";
        return getActivity().shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS) ? "prompt" : "denied";
    }
}
