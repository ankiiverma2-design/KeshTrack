package com.keshtrack.app;

import android.webkit.JavascriptInterface;

/** Narrow bridge for capabilities that embedded WebView does not provide reliably. */
public final class NativeBridge {
    private final MainActivity activity;

    NativeBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public String platform() {
        return "android";
    }

    @JavascriptInterface
    public void shareBase64(String base64, String mimeType, String filename, String text) {
        activity.shareBase64(base64, mimeType, filename, text);
    }

    @JavascriptInterface
    public void downloadBase64(String base64, String mimeType, String filename) {
        activity.downloadBase64(base64, mimeType, filename);
    }

    @JavascriptInterface
    public void printHtml(String html) {
        activity.printHtml(html);
    }

    @JavascriptInterface
    public void scheduleReminder(double dueAtMillis) {
        activity.scheduleReminder((long) dueAtMillis);
    }

    @JavascriptInterface
    public void cancelReminder() {
        activity.cancelReminder();
    }

    @JavascriptInterface
    public void clearPrivateFiles() {
        activity.clearPrivateFiles();
    }
}
