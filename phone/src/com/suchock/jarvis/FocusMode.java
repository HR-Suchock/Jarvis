package com.suchock.jarvis;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

/** Focus mode: turns on Android Do Not Disturb (priority only) for a set time and puts it back afterwards. Needs the user's one-time
 *  "Do Not Disturb access" permission for Jarvis. It silences by Android's own rules; it cannot list what was silenced. */
final class FocusMode {
    private static final String PREF = "jarvis_focus";
    private static final Handler H = new Handler(Looper.getMainLooper());
    private static Runnable pending;

    static String start(Context c, int minutes) {
        if (Build.VERSION.SDK_INT < 23) return "Focus mode needs Android 6 or newer.";
        Context app = c.getApplicationContext();
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return "I cannot reach Do Not Disturb on this phone.";
        if (!nm.isNotificationPolicyAccessGranted()) {
            try {
                Intent i = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                app.startActivity(i);
            } catch (Throwable ignored) {
            }
            return "NEEDACCESS: Allow Jarvis under Do Not Disturb access, then ask for focus mode again.";
        }
        minutes = Math.max(1, Math.min(480, minutes));
        SharedPreferences p = app.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        if (p.getLong("end", 0) < System.currentTimeMillis()) p.edit().putInt("prev", nm.getCurrentInterruptionFilter()).apply();   // keep the first real setting if extended
        long end = System.currentTimeMillis() + minutes * 60000L;
        p.edit().putLong("end", end).apply();
        nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY);
        arm(app, end - System.currentTimeMillis());
        JarvisOrbWidget.refresh(app);
        return "Focus mode on for " + minutes + " minute" + (minutes == 1 ? "" : "s") + ". Calls and alerts follow your Do Not Disturb priority list.";
    }

    static String stop(Context c) {
        Context app = c.getApplicationContext();
        SharedPreferences p = app.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        boolean was = p.getLong("end", 0) > 0;
        restore(app);
        return was ? "Focus mode is off." : "Focus mode was not on.";
    }

    /** Called at app start: if the time ran out while the app was closed, put the phone back. */
    static void check(Context c) {
        Context app = c.getApplicationContext();
        SharedPreferences p = app.getSharedPreferences(PREF, Context.MODE_PRIVATE);
        long end = p.getLong("end", 0);
        if (end == 0) return;
        if (end <= System.currentTimeMillis()) restore(app); else arm(app, end - System.currentTimeMillis());
    }

    static long left(Context c) {
        long end = c.getApplicationContext().getSharedPreferences(PREF, Context.MODE_PRIVATE).getLong("end", 0);
        return Math.max(0, end - System.currentTimeMillis());
    }

    private static void arm(final Context app, long ms) {
        if (pending != null) H.removeCallbacks(pending);
        pending = new Runnable() {
            @Override
            public void run() {
                restore(app);
                Bridge b = Bridge.current;
                if (b != null) try { b.emit("focusEnded", new org.json.JSONObject()); } catch (Throwable ignored) { }
            }
        };
        H.postDelayed(pending, Math.max(500, ms));
    }

    private static void restore(Context app) {
        try {
            if (pending != null) H.removeCallbacks(pending);
            pending = null;
            SharedPreferences p = app.getSharedPreferences(PREF, Context.MODE_PRIVATE);
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && Build.VERSION.SDK_INT >= 23 && nm.isNotificationPolicyAccessGranted() && p.getLong("end", 0) > 0) {
                int prev = p.getInt("prev", NotificationManager.INTERRUPTION_FILTER_ALL);
                nm.setInterruptionFilter(prev == NotificationManager.INTERRUPTION_FILTER_UNKNOWN ? NotificationManager.INTERRUPTION_FILTER_ALL : prev);
            }
            p.edit().putLong("end", 0).apply();
            JarvisOrbWidget.refresh(app);
        } catch (Throwable ignored) {
        }
    }
}
// CRB-MARK b15c04e7c354
