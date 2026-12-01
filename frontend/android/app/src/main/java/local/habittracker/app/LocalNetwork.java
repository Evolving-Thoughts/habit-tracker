package local.habittracker.app;

import java.net.URI;
import java.net.URISyntaxException;

/**
 * The WLAN-Dev build loads the page from the PC in the same network
 * (docs/android-test.md). From Android 17 an app that targets it needs the
 * runtime permission {@code ACCESS_LOCAL_NETWORK} for that, and the WebView
 * inherits it from the app. The live build loads over the internet and
 * never asks. DNS to the network's own server needs no permission, so the
 * website filter of the Fokus-Sperre is not affected.
 */
final class LocalNetwork {
    static final String PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK";
    /** Android 17, from which the permission is enforced. */
    static final int ENFORCED_SDK = 37;

    private LocalNetwork() {}

    /**
     * Whether the app loads its page from the local network: an http
     * address (capacitor.config.ts allows cleartext only for the dev server)
     * that is not this device itself.
     */
    static boolean servesLocally(String serverUrl) {
        if (serverUrl == null) return false;
        URI uri;
        try {
            uri = new URI(serverUrl);
        } catch (URISyntaxException error) {
            return false;
        }
        if (!"http".equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost();
        return host != null && !host.equalsIgnoreCase("localhost") && !host.startsWith("127.");
    }
}
