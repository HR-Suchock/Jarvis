package com.suchock.jarvis;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.view.Surface;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;

/**
 * Records video (with sound) while the phone is locked or Jarvis is in the background.
 * Android requires this to run as a foreground service, so a notification "Jarvis is recording" with a STOP button is ALWAYS shown.
 * It is not hidden and cannot be hidden. Videos are saved to Movies/Jarvis. Use it only for recording you are entitled to make.
 */
public class RecordService extends Service {
    static final String ACT_START = "com.suchock.jarvis.REC_START", ACT_STOP = "com.suchock.jarvis.REC_STOP";
    private static final String CH = "jarvis_rec";
    private static final int NID = 4417, MAX_MIN = 60;
    private static volatile boolean running;
    private static volatile String lastName = "";
    private static volatile long startedAt;

    private HandlerThread ht;
    private Handler h;
    private CameraDevice cam;
    private CameraCaptureSession sess;
    private MediaRecorder mr;
    private ParcelFileDescriptor pfd;
    private Uri uri;
    private File file;
    private String name = "";
    private boolean started;

    static boolean isRunning() { return running; }

    static String status() {
        if (!running) return "Not recording.";
        long s = (System.currentTimeMillis() - startedAt) / 1000;
        return "Recording for " + (s / 60) + " minutes " + (s % 60) + " seconds.";
    }

    static String begin(Context c, boolean front) {
        Context app = c.getApplicationContext();
        if (running) return "Already recording. " + status();
        if (app.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED
                || app.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            return "NEEDPERM: Allow the camera and microphone for Jarvis, then ask again.";
        Intent i = new Intent(app, RecordService.class).setAction(ACT_START).putExtra("front", front);
        try {
            if (Build.VERSION.SDK_INT >= 26) app.startForegroundService(i); else app.startService(i);
        } catch (Throwable t) {
            return "Android did not let me start the recorder from here. Open Jarvis on the phone and try again.";
        }
        return "Recording started with the " + (front ? "front" : "back") + " camera. A notification stays on while it records, and you can lock the phone. Say stop recording to finish.";
    }

    static String end(Context c) {
        if (!running) return "I was not recording.";
        Context app = c.getApplicationContext();
        try { app.startService(new Intent(app, RecordService.class).setAction(ACT_STOP)); } catch (Throwable ignored) { }
        return "Stopping the recording. It will be saved in Movies/Jarvis.";
    }

    @Override
    public IBinder onBind(Intent i) { return null; }

    @Override
    public int onStartCommand(Intent in, int flags, int startId) {
        String a = in == null ? null : in.getAction();
        if (ACT_STOP.equals(a)) {
            if (running) finish("Recording saved"); else { stopForegroundCompat(); stopSelf(); }
            return START_NOT_STICKY;
        }
        if (running) return START_NOT_STICKY;
        boolean front = in != null && in.getBooleanExtra("front", false);
        if (!goForeground()) { stopSelf(); return START_NOT_STICKY; }
        running = true;
        startedAt = System.currentTimeMillis();
        JarvisOrbWidget.refresh(this);
        ht = new HandlerThread("jarvis-rec");
        ht.start();
        h = new Handler(ht.getLooper());
        open(front);
        return START_NOT_STICKY;
    }

    private boolean goForeground() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26 && nm != null) nm.createNotificationChannel(new NotificationChannel(CH, "Video recording", NotificationManager.IMPORTANCE_LOW));
            PendingIntent stop = PendingIntent.getService(this, 31, new Intent(this, RecordService.class).setAction(ACT_STOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
            b.setContentTitle("Jarvis is recording video").setContentText("Tap STOP to finish. Saved to Movies/Jarvis.")
                    .setSmallIcon(android.R.drawable.presence_video_online).setOngoing(true)
                    .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_pause, "STOP", stop).build());
            Notification n = b.build();
            if (Build.VERSION.SDK_INT >= 30) startForeground(NID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA | ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            else startForeground(NID, n);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private void open(boolean front) {
        try {
            CameraManager cm = (CameraManager) getSystemService(CAMERA_SERVICE);
            String id = null;
            int want = front ? CameraCharacteristics.LENS_FACING_FRONT : CameraCharacteristics.LENS_FACING_BACK;
            for (String s : cm.getCameraIdList()) {
                Integer f = cm.getCameraCharacteristics(s).get(CameraCharacteristics.LENS_FACING);
                if (f != null && f == want) { id = s; break; }
            }
            if (id == null && cm.getCameraIdList().length > 0) id = cm.getCameraIdList()[0];
            if (id == null) { fail("This phone has no camera I can use."); return; }
            Integer so = cm.getCameraCharacteristics(id).get(CameraCharacteristics.SENSOR_ORIENTATION);
            prepareRecorder(so == null ? 90 : so);
            cm.openCamera(id, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice d) { cam = d; session(); }
                @Override public void onDisconnected(CameraDevice d) { d.close(); finish("Camera was taken by another app. Recording saved"); }
                @Override public void onError(CameraDevice d, int e) { d.close(); fail("The camera could not start (error " + e + ")."); }
            }, h);
        } catch (SecurityException e) {
            fail("Camera permission is missing.");
        } catch (Throwable t) {
            fail("The recorder could not start.");
        }
    }

    private void prepareRecorder(int orientation) throws Exception {
        name = "Jarvis_" + new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date()) + ".mp4";
        mr = new MediaRecorder();
        mr.setAudioSource(MediaRecorder.AudioSource.MIC);
        mr.setVideoSource(MediaRecorder.VideoSource.SURFACE);
        mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Video.Media.DISPLAY_NAME, name);
            v.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
            v.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Jarvis");
            v.put(MediaStore.Video.Media.IS_PENDING, 1);
            uri = getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v);
            pfd = getContentResolver().openFileDescriptor(uri, "rw");
            mr.setOutputFile(pfd.getFileDescriptor());
        } else {
            File dir = new File(getExternalFilesDir(Environment.DIRECTORY_MOVIES), "Jarvis");
            dir.mkdirs();
            file = new File(dir, name);
            mr.setOutputFile(file.getAbsolutePath());
        }
        mr.setVideoEncodingBitRate(4000000);
        mr.setVideoFrameRate(30);
        mr.setVideoSize(1280, 720);
        mr.setVideoEncoder(MediaRecorder.VideoEncoder.H264);
        mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
        mr.setAudioEncodingBitRate(128000);
        mr.setAudioSamplingRate(44100);
        mr.setOrientationHint(orientation);
        mr.setMaxDuration(MAX_MIN * 60 * 1000);
        mr.setMaxFileSize(2000000000L);
        mr.setOnInfoListener(new MediaRecorder.OnInfoListener() {
            @Override public void onInfo(MediaRecorder m, int what, int extra) {
                if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED || what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED) finish("Recording reached its limit and was saved");
            }
        });
        mr.prepare();
    }

    private void session() {
        try {
            final Surface s = mr.getSurface();
            final CaptureRequest.Builder rb = cam.createCaptureRequest(CameraDevice.TEMPLATE_RECORD);
            rb.addTarget(s);
            cam.createCaptureSession(Arrays.asList(s), new CameraCaptureSession.StateCallback() {
                @Override public void onConfigured(CameraCaptureSession cs) {
                    sess = cs;
                    try {
                        rb.set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO);
                        cs.setRepeatingRequest(rb.build(), null, h);
                        mr.start();
                        started = true;
                        lastName = name;
                    } catch (Throwable t) { fail("The recorder could not start."); }
                }
                @Override public void onConfigureFailed(CameraCaptureSession cs) { fail("The camera could not be set up for video."); }
            }, h);
        } catch (CameraAccessException e) {
            fail("The camera is busy or blocked by Android.");
        } catch (Throwable t) {
            fail("The recorder could not start.");
        }
    }

    private void fail(String msg) {
        tell(msg, false);
        cleanup(false);
    }

    private void finish(String msg) {
        boolean ok = cleanup(true);
        tell(ok ? msg + " in Movies/Jarvis (" + name + ")." : "The recording could not be saved.", ok);
    }

    private boolean cleanup(boolean keep) {
        boolean saved = false;
        try { if (sess != null) { sess.stopRepeating(); sess.close(); } } catch (Throwable ignored) { }
        try { if (mr != null && started) { mr.stop(); saved = true; } } catch (Throwable ignored) { saved = false; }
        try { if (mr != null) { mr.reset(); mr.release(); } } catch (Throwable ignored) { }
        try { if (cam != null) cam.close(); } catch (Throwable ignored) { }
        try { if (pfd != null) pfd.close(); } catch (Throwable ignored) { }
        try {
            if (uri != null) {
                if (saved && keep) { ContentValues v = new ContentValues(); v.put(MediaStore.Video.Media.IS_PENDING, 0); getContentResolver().update(uri, v, null, null); }
                else getContentResolver().delete(uri, null, null);
            } else if (file != null && !(saved && keep)) { file.delete(); }
        } catch (Throwable ignored) { }
        sess = null; mr = null; cam = null; pfd = null; uri = null; started = false;
        running = false;
        JarvisOrbWidget.refresh(this);
        if (ht != null) { ht.quitSafely(); ht = null; }
        stopForegroundCompat();
        stopSelf();
        return saved && keep;
    }

    private void tell(String msg, boolean ok) {
        Bridge b = Bridge.current;
        if (b != null) {
            try { b.emit("recordDone", new org.json.JSONObject().put("ok", ok).put("msg", msg).put("name", name)); } catch (Throwable ignored) { }
        }
    }

    private void stopForegroundCompat() {
        try { if (Build.VERSION.SDK_INT >= 24) stopForeground(Service.STOP_FOREGROUND_REMOVE); else stopForeground(true); } catch (Throwable ignored) { }
    }

    @Override
    public void onDestroy() {
        if (running) cleanup(true);
        super.onDestroy();
    }
}
// CRB-MARK 27b45421305e
