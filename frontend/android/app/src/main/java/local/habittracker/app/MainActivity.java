package local.habittracker.app;

import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import local.habittracker.app.back.BackButtonPlugin;
import local.habittracker.app.focus.FocusBlockPlugin;
import local.habittracker.app.nudge.NudgePlugin;
import local.habittracker.app.reminders.ReminderPlugin;
import local.habittracker.app.sound.FocusSoundPlugin;
import local.habittracker.app.speech.SpeechPlugin;
import local.habittracker.app.wake.WakePlugin;
import local.habittracker.app.widgets.WidgetPlugin;

public class MainActivity extends BridgeActivity {
    // The first load of the dev server failed without the permission.
    private final ActivityResultLauncher<String> localNetwork = registerForActivityResult(
        new ActivityResultContracts.RequestPermission(),
        granted -> {
            if (granted) getBridge().reload();
        }
    );

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugins (Back, Fokus-Sperre, Erinnerungen bei Ablenkung, Erinnerungen, Fokus-Klänge, Spracheingabe, Widgets, Wecken); npm plugins register themselves.
        registerPlugin(BackButtonPlugin.class);
        registerPlugin(FocusBlockPlugin.class);
        registerPlugin(NudgePlugin.class);
        registerPlugin(ReminderPlugin.class);
        registerPlugin(FocusSoundPlugin.class);
        registerPlugin(SpeechPlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(WakePlugin.class);
        super.onCreate(savedInstanceState);
        KeyboardInsets.apply(getBridge().getWebView());
        askForLocalNetwork();
    }

    private void askForLocalNetwork() {
        if (Build.VERSION.SDK_INT < LocalNetwork.ENFORCED_SDK) return;
        if (!LocalNetwork.servesLocally(getBridge().getServerUrl())) return;
        if (ContextCompat.checkSelfPermission(this, LocalNetwork.PERMISSION) == PackageManager.PERMISSION_GRANTED) return;
        localNetwork.launch(LocalNetwork.PERMISSION);
    }
}
