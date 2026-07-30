# Javascript interface methods are called by WebView reflection.
-keepclassmembers class com.keshtrack.app.NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}

-keep class com.keshtrack.app.CaptureFileProvider { *; }
-keep class com.keshtrack.app.ReminderReceiver { *; }
-keep class com.keshtrack.app.BootReceiver { *; }
