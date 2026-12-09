package com.suchock.jarvis;

import android.content.ContentUris;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;

/** Reads the phone calendar (title, time, place) and, only when you ask Jarvis to add an event, writes that one event. Nothing leaves the phone except through the encrypted Device Link. */
final class CalendarHelper {
    private CalendarHelper() { }

    static boolean allowed(Context c) {
        return c.checkSelfPermission("android.permission.READ_CALENDAR") == PackageManager.PERMISSION_GRANTED;
    }

    static boolean canWrite(Context c) {
        return allowed(c) && c.checkSelfPermission("android.permission.WRITE_CALENDAR") == PackageManager.PERMISSION_GRANTED;
    }

    /** Adds one event to the best writable calendar and reads it back to prove it exists. Returns null on success or a plain reason on failure. */
    static String insert(Context c, String title, long begin, long durMs, int remindMin) {
        if (!canWrite(c)) return "no permission";
        Cursor cur = null;
        long calId = -1;
        try {
            cur = c.getContentResolver().query(CalendarContract.Calendars.CONTENT_URI,
                    new String[]{CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.IS_PRIMARY, CalendarContract.Calendars.VISIBLE},
                    CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL + ">=500", null, null);
            int best = -1;
            while (cur != null && cur.moveToNext()) {
                int score = (cur.getInt(2) == 1 ? 2 : 0) + (cur.getInt(3) == 1 ? 1 : 0);
                if (score > best) { best = score; calId = cur.getLong(0); }
            }
        } catch (Exception e) {
            return "the calendar could not be read";
        } finally {
            if (cur != null) cur.close();
        }
        if (calId < 0) return "there is no calendar on this phone that can take new events";
        try {
            android.content.ContentValues v = new android.content.ContentValues();
            v.put(CalendarContract.Events.CALENDAR_ID, calId);
            v.put(CalendarContract.Events.TITLE, title);
            v.put(CalendarContract.Events.DTSTART, begin);
            v.put(CalendarContract.Events.DTEND, begin + durMs);
            v.put(CalendarContract.Events.EVENT_TIMEZONE, java.util.TimeZone.getDefault().getID());
            Uri u = c.getContentResolver().insert(CalendarContract.Events.CONTENT_URI, v);
            if (u == null) return "the calendar refused the event";
            long id = ContentUris.parseId(u);
            if (remindMin >= 0) {
                android.content.ContentValues r = new android.content.ContentValues();
                r.put(CalendarContract.Reminders.EVENT_ID, id);
                r.put(CalendarContract.Reminders.MINUTES, remindMin);
                r.put(CalendarContract.Reminders.METHOD, CalendarContract.Reminders.METHOD_ALERT);
                try { c.getContentResolver().insert(CalendarContract.Reminders.CONTENT_URI, r); } catch (Exception e) { /* the event itself is still saved */ }
            }
            Cursor chk = c.getContentResolver().query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id),
                    new String[]{CalendarContract.Events.TITLE, CalendarContract.Events.DTSTART}, null, null, null);
            boolean found = false;
            try { found = chk != null && chk.moveToFirst() && chk.getLong(1) == begin; } finally { if (chk != null) chk.close(); }
            return found ? null : "I could not confirm that the event was saved";
        } catch (Exception e) {
            return "the calendar refused the event";
        }
    }

    private static String esc(String s) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length() && i < 120; i++) {
            char ch = s.charAt(i);
            if (ch == '"' || ch == '\\') b.append('\\').append(ch);
            else if (ch < 32) b.append(' ');
            else b.append(ch);
        }
        return b.toString();
    }

    /** JSON array text of the events from now (or the start of today) until `days` days ahead, at most 40; null when there is no permission. */
    static String query(Context c, int days) {
        if (!allowed(c)) return null;
        if (days < 1) days = 1;
        if (days > 31) days = 31;
        java.util.Calendar cal = java.util.Calendar.getInstance();
        cal.set(java.util.Calendar.HOUR_OF_DAY, 0);
        cal.set(java.util.Calendar.MINUTE, 0);
        cal.set(java.util.Calendar.SECOND, 0);
        cal.set(java.util.Calendar.MILLISECOND, 0);
        long from = cal.getTimeInMillis();
        long to = from + days * 86400000L;
        Uri.Builder ub = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(ub, from);
        ContentUris.appendId(ub, to);
        StringBuilder out = new StringBuilder("[");
        Cursor cur = null;
        try {
            cur = c.getContentResolver().query(ub.build(),
                    new String[]{CalendarContract.Instances.TITLE, CalendarContract.Instances.BEGIN, CalendarContract.Instances.END,
                            CalendarContract.Instances.ALL_DAY, CalendarContract.Instances.EVENT_LOCATION},
                    null, null, CalendarContract.Instances.BEGIN + " ASC");
            int n = 0;
            long now = System.currentTimeMillis();
            while (cur != null && cur.moveToNext() && n < 40) {
                long end = cur.getLong(2);
                if (cur.getInt(3) == 0 && end < now) continue;   // already finished today
                if (n > 0) out.append(',');
                out.append("{\"t\":\"").append(esc(cur.getString(0))).append("\",\"s\":").append(cur.getLong(1))
                        .append(",\"e\":").append(end).append(",\"a\":").append(cur.getInt(3) == 1 ? "true" : "false")
                        .append(",\"l\":\"").append(esc(cur.getString(4))).append("\"}");
                n++;
            }
        } catch (Exception e) {
            return "[]";
        } finally {
            if (cur != null) cur.close();
        }
        return out.append(']').toString();
    }
}
// CRB-MARK 01445dd7bbee
