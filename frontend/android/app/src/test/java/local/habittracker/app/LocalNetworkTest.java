package local.habittracker.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class LocalNetworkTest {
    @Test
    public void asksForTheDevServerInTheWlan() {
        assertTrue(LocalNetwork.servesLocally("http://192.168.178.22:5174"));
    }

    @Test
    public void neverAsksForTheLiveServer() {
        assertFalse(LocalNetwork.servesLocally("https://plan.evolving-thoughts.com"));
    }

    @Test
    public void neverAsksForThisDeviceItself() {
        assertFalse(LocalNetwork.servesLocally("http://localhost:5173"));
        assertFalse(LocalNetwork.servesLocally("http://127.0.0.1:5173"));
    }

    @Test
    public void neverAsksWithoutAUsableAddress() {
        assertFalse(LocalNetwork.servesLocally(null));
        assertFalse(LocalNetwork.servesLocally("http://bad address"));
    }
}
