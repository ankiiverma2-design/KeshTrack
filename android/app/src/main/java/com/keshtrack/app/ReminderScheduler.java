package com.keshtrack.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Best-effort monthly reminder scheduling without exact-alarm permission. */
public final class ReminderScheduler {
    private static final String PREFS = "keshtrack_native_reminder";
    private static final String ENABLED = "enabled";
    private static final String DUE_AT = "due_at";
    private static final int REQUEST_CODE = 4102;

    private ReminderScheduler() {}

    public static void schedule(Context context, long dueAt) {
        if (dueAt <= 0) return;
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putBoolean(ENABLED, true).putLong(DUE_AT, dueAt).apply();

        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, Math.max(dueAt, System.currentTimeMillis() + 1000), pending(context));
        }
    }

    public static void cancel(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putBoolean(ENABLED, false).remove(DUE_AT).apply();
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) alarms.cancel(pending(context));
    }

    public static void restore(Context context) {
        SharedPreferences preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!preferences.getBoolean(ENABLED, false)) return;
        long dueAt = preferences.getLong(DUE_AT, 0);
        if (dueAt > 0) schedule(context, dueAt);
    }

    private static PendingIntent pending(Context context) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        return PendingIntent.getBroadcast(context, REQUEST_CODE, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
