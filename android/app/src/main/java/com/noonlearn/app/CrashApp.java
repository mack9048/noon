package com.noonlearn.app;

import android.app.Application;
import android.content.Intent;
import android.os.Process;
import android.util.Log;

/** Shows the technical reason on screen if the app ever crashes, so it can be reported. */
public class CrashApp extends Application {
    @Override public void onCreate() {
        super.onCreate();
        final Thread.UncaughtExceptionHandler old = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try {
                Intent i = new Intent(this, CrashViewActivity.class)
                    .putExtra("trace", Log.getStackTraceString(e))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                startActivity(i);
                Thread.sleep(400);
            } catch (Throwable ignored) { /* fall through to the normal crash */ }
            if (old != null) old.uncaughtException(t, e);
            else { Process.killProcess(Process.myPid()); System.exit(10); }
        });
    }
}
