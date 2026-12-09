package com.suchock.jarvis;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.widget.RemoteViews;

import org.json.JSONObject;

/** Home-screen widget: a live, slowly turning Jarvis orb (24 pre-drawn frames in a ViewFlipper) beside what Jarvis is doing:
 *  connection, linked device, focus/recording state and open tasks. Time and battery are left to the other Jarvis widgets. */
public class JarvisOrbWidget extends AppWidgetProvider {
    private static final String PREF = "jarvis_orb", KEY = "info";

    static void save(Context c, String json) {
        try {
            new JSONObject(json == null ? "{}" : json);
            c.getApplicationContext().getSharedPreferences(PREF, Context.MODE_PRIVATE).edit().putString(KEY, json).apply();
            refresh(c);
        } catch (Throwable ignored) {
        }
    }

    static boolean any(Context c) {
        try {
            Context app = c.getApplicationContext();
            int[] ids = AppWidgetManager.getInstance(app).getAppWidgetIds(new ComponentName(app, JarvisOrbWidget.class));
            return ids != null && ids.length > 0;
        } catch (Throwable t) {
            return false;
        }
    }

    static void refresh(Context c) {
        try {
            Context app = c.getApplicationContext();
            AppWidgetManager mgr = AppWidgetManager.getInstance(app);
            int[] ids = mgr.getAppWidgetIds(new ComponentName(app, JarvisOrbWidget.class));
            if (ids != null && ids.length > 0) build(app, mgr, ids);
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        try { build(ctx, mgr, ids); } catch (Throwable ignored) { }
    }

    @Override
    public void onEnabled(Context ctx) { JarvisWidget.schedule(ctx); }

    @Override
    public void onDisabled(Context ctx) { if (!JarvisWidget.anyWidget(ctx)) JarvisWidget.unschedule(ctx); }

    private static void build(Context ctx, AppWidgetManager mgr, int[] ids) {
        int layout = ctx.getResources().getIdentifier("widget_orb", "layout", ctx.getPackageName());
        if (layout == 0) return;
        String theme = ctx.getSharedPreferences("jarvis_ui", Context.MODE_PRIVATE).getString("theme", "cyan");
        int ac = JarvisWidget.accent(theme);
        String net = netLine(ctx), link = "LINK  --", now = "NOW  Ready", tasks = "TASKS  --";
        try {
            JSONObject o = new JSONObject(ctx.getSharedPreferences(PREF, Context.MODE_PRIVATE).getString(KEY, "{}"));
            if (o.has("link")) link = "LINK  " + o.optString("link");
            if (o.has("todos")) tasks = "TASKS  " + o.optInt("todos") + " open" + (o.has("spend") ? "  /  spent " + o.optString("spend") : "");
        } catch (Throwable ignored) {
        }
        long fl = FocusMode.left(ctx);
        if (RecordService.isRunning()) now = "NOW  Recording video";
        else if (fl > 0) now = "NOW  Focus, " + ((fl + 59999) / 60000) + " min left";
        Intent i = new Intent(ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(ctx, 9, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        for (int wid : ids) {
            RemoteViews rv = new RemoteViews(ctx.getPackageName(), layout);
            for (int f = 0; f < 24; f++) rv.setInt(JarvisWidget.id(ctx, "wo_f" + f), "setColorFilter", ac);   // frames are white; tint = theme colour
            rv.setTextColor(JarvisWidget.id(ctx, "wo_brand"), ac);
            rv.setTextViewText(JarvisWidget.id(ctx, "wo_l1"), net);
            rv.setTextViewText(JarvisWidget.id(ctx, "wo_l2"), link);
            rv.setTextViewText(JarvisWidget.id(ctx, "wo_l3"), now);
            rv.setTextViewText(JarvisWidget.id(ctx, "wo_l4"), tasks);
            rv.setOnClickPendingIntent(JarvisWidget.id(ctx, "wo_root"), pi);
            mgr.updateAppWidget(wid, rv);
        }
    }

    /** "NET  Wi-Fi, 72 Mbps" / "NET  Mobile data" / "NET  Offline" from Android's own connection info (no extra permission). */
    private static String netLine(Context ctx) {
        try {
            ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            Network n = cm == null ? null : cm.getActiveNetwork();
            NetworkCapabilities nc = n == null ? null : cm.getNetworkCapabilities(n);
            if (nc == null || !nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) return "NET  Offline";
            int down = nc.getLinkDownstreamBandwidthKbps() / 1000;
            String kind = nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ? "Wi-Fi" : nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) ? "Mobile data" : "Online";
            return "NET  " + kind + (down > 0 ? ", up to " + down + " Mbps" : "");
        } catch (Throwable t) {
            return "NET  --";
        }
    }
}
// CRB-MARK 0d48d13350f0
