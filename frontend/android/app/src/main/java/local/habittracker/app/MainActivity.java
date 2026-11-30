package local.habittracker.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import local.habittracker.app.back.BackButtonPlugin;
import local.habittracker.app.focus.FocusBlockPlugin;
import local.habittracker.app.nudge.NudgePlugin;
import local.habittracker.app.sound.FocusSoundPlugin;
import local.habittracker.app.speech.SpeechPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own plugins (Back, Fokus-Sperre, Erinnerungen, Fokus-Klänge, Spracheingabe); npm plugins register themselves.
        registerPlugin(BackButtonPlugin.class);
        registerPlugin(FocusBlockPlugin.class);
        registerPlugin(NudgePlugin.class);
        registerPlugin(FocusSoundPlugin.class);
        registerPlugin(SpeechPlugin.class);
        super.onCreate(savedInstanceState);
        // After Capacitor's own edge-to-edge handler, which it replaces.
        KeyboardInsets.apply(getBridge().getWebView());
    }
}
