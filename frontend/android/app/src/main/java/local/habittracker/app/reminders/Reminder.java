package local.habittracker.app.reminders;

/**
 * One reminder of the server's plan (GET /api/reminders/schedule,
 * docs/native-notifications.md), its times already on this phone's clock.
 * It may show from `dueAtMs` until `expiresAtMs`, once per `key`.
 */
final class Reminder {
    final String key;
    final String kind;
    final long dueAtMs;
    final long expiresAtMs;
    final String title;
    final String body;
    /** The app's path a tap opens, e.g. "/fokus". */
    final String open;

    Reminder(String key, String kind, long dueAtMs, long expiresAtMs, String title, String body, String open) {
        this.key = key;
        this.kind = kind;
        this.dueAtMs = dueAtMs;
        this.expiresAtMs = expiresAtMs;
        this.title = title;
        this.body = body;
        this.open = open;
    }
}
