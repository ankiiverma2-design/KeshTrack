package com.keshtrack.app;

import android.Manifest;
import android.app.Activity;
import android.app.PrintManager;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Parcelable;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Locale;

/** Native Android shell for the KeshTrack web application. */
public final class MainActivity extends Activity {
    private static final int REQUEST_CAMERA_PERMISSION = 1001;
    private static final int REQUEST_NOTIFICATION_PERMISSION = 1002;
    private static final int REQUEST_FILE_CHOOSER = 1003;
    private static final int REQUEST_CREATE_DOCUMENT = 1004;

    private FrameLayout root;
    private WebView webView;
    private WebView printWebView;
    private boolean pageReady;
    private boolean openCaptureWhenReady;

    private PermissionRequest pendingWebPermission;
    private ValueCallback<Uri[]> pendingFileCallback;
    private Uri pendingCameraUri;
    private boolean pendingCaptureAfterPermission;
    private byte[] pendingDownloadBytes;
    private String pendingDownloadMime;
    private String pendingDownloadName;

    @Override
    @SuppressWarnings("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        ReminderReceiver.createChannel(this);
        // Remove stale temporary capture/share artifacts from a previous process.
        CaptureFileProvider.clearFiles(this);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(247, 248, 248));
        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setUserAgentString(settings.getUserAgentString() + " KeshTrackAndroid/1.0");

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);

        webView.addJavascriptInterface(new NativeBridge(this), "AndroidBridge");
        webView.setWebViewClient(new AppWebViewClient(this));
        webView.setWebChromeClient(new KeshTrackChromeClient());
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            if (url != null && (url.startsWith("https://") || url.startsWith("http://"))) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); }
                catch (Exception ignored) { toast("No app can open this download"); }
            }
        });

        openCaptureWhenReady = ReminderReceiver.ACTION_OPEN_CAPTURE.equals(getIntent().getAction());
        if (state == null) {
            webView.loadUrl(AppWebViewClient.APP_URL + (openCaptureWhenReady ? "?view=capture" : "?native=1"));
        } else {
            webView.restoreState(state);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (ReminderReceiver.ACTION_OPEN_CAPTURE.equals(intent.getAction())) openCapture();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    void onAppPageFinished() {
        pageReady = true;
        if (openCaptureWhenReady) openCapture();
    }

    boolean isTrustedPage() {
        // Must only be called on the UI thread. NativeBridge dispatches all
        // state-changing operations to the UI thread before this check.
        String url = webView == null ? null : webView.getUrl();
        return url != null && url.startsWith(AppWebViewClient.APP_ORIGIN + "/web/");
    }

    private void openCapture() {
        openCaptureWhenReady = true;
        if (!pageReady) return;
        openCaptureWhenReady = false;
        webView.evaluateJavascript(
                "window.KeshTrackNative&&window.KeshTrackNative.openCapture?window.KeshTrackNative.openCapture():document.querySelector('[data-nav=\"capture\"]')?.click()",
                null);
    }

    @Override
    public void onBackPressed() {
        if (!pageReady) { super.onBackPressed(); return; }
        webView.evaluateJavascript(
                "(function(){return !!(window.KeshTrackNative&&window.KeshTrackNative.handleBack&&window.KeshTrackNative.handleBack());})()",
                value -> {
                    if ("true".equals(value)) return;
                    if (webView.canGoBack()) webView.goBack();
                    else MainActivity.super.onBackPressed();
                });
    }

    @Override protected void onPause() {
        webView.evaluateJavascript("window.dispatchEvent(new Event('pagehide'))", null);
        webView.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        webView.onResume();
    }

    @Override protected void onDestroy() {
        if (pendingFileCallback != null) pendingFileCallback.onReceiveValue(null);
        if (pendingCameraUri != null) getContentResolver().delete(pendingCameraUri, null, null);
        if (pendingWebPermission != null) pendingWebPermission.deny();
        if (printWebView != null) printWebView.destroy();
        webView.removeJavascriptInterface("AndroidBridge");
        webView.destroy();
        super.onDestroy();
    }

    /* ---------------- Web permissions ---------------- */
    private void handleWebPermission(PermissionRequest request) {
        Uri origin = request.getOrigin();
        if (origin == null || !AppWebViewClient.APP_HOST.equals(origin.getHost())) {
            request.deny();
            return;
        }
        boolean asksCamera = false;
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) asksCamera = true;
            else { request.deny(); return; }
        }
        if (!asksCamera) { request.deny(); return; }
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            if (pendingWebPermission != null) pendingWebPermission.deny();
            pendingWebPermission = request;
            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQUEST_CAMERA_PERMISSION);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_CAMERA_PERMISSION) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingWebPermission != null) {
                if (granted) pendingWebPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                else {
                    pendingWebPermission.deny();
                    toast("Camera permission is needed for live alignment. Gallery still works.");
                }
                pendingWebPermission = null;
            }
            if (pendingCaptureAfterPermission) {
                pendingCaptureAfterPermission = false;
                launchFileChooser(false, granted);
            }
            return;
        }
        if (requestCode == REQUEST_NOTIFICATION_PERMISSION) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            toast(granted ? "Android notifications enabled" : "Notification permission denied — in-app reminders still work");
        }
    }

    /* ---------------- File chooser / camera capture ---------------- */
    private boolean showFileChooser(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (pendingFileCallback != null) pendingFileCallback.onReceiveValue(null);
        if (pendingCameraUri != null) getContentResolver().delete(pendingCameraUri, null, null);
        pendingFileCallback = callback;
        pendingCameraUri = null;

        String[] acceptTypes = params.getAcceptTypes();
        String accept = acceptTypes == null ? "" : String.join(",", acceptTypes).toLowerCase(Locale.US);
        boolean json = accept.contains("json");
        boolean capture = !json && params.isCaptureEnabled();

        if (capture && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            pendingCaptureAfterPermission = true;
            requestPermissions(new String[]{Manifest.permission.CAMERA}, REQUEST_CAMERA_PERMISSION);
            return true;
        }
        return launchFileChooser(json, capture);
    }

    private boolean launchFileChooser(boolean json, boolean captureRequested) {
        if (pendingFileCallback == null) return false;
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(json ? "application/json" : "image/*");

        Intent launch = picker;
        if (!json && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            Intent camera = createCameraIntent();
            if (captureRequested && camera != null) {
                launch = camera;
            } else if (camera != null) {
                Intent chooser = Intent.createChooser(picker, "Choose photo");
                chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Parcelable[]{camera});
                launch = chooser;
            }
        }

        try {
            startActivityForResult(launch, REQUEST_FILE_CHOOSER);
            return true;
        } catch (Exception error) {
            pendingFileCallback.onReceiveValue(null);
            pendingFileCallback = null;
            if (pendingCameraUri != null) getContentResolver().delete(pendingCameraUri, null, null);
            pendingCameraUri = null;
            toast("No compatible file or camera app found");
            return false;
        }
    }

    private Intent createCameraIntent() {
        if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return null;
        if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) return null;
        try {
            File file = CaptureFileProvider.newFile(this, "capture-" + System.currentTimeMillis() + ".jpg");
            pendingCameraUri = CaptureFileProvider.uriForFile(this, file);
            return new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, pendingCameraUri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                    .setClipData(ClipData.newRawUri("KeshTrack photo", pendingCameraUri));
        } catch (IOException error) {
            pendingCameraUri = null;
            return null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_FILE_CHOOSER) {
            if (pendingFileCallback == null) return;
            Uri cameraUri = pendingCameraUri;
            boolean usedCamera = false;
            Uri[] result = null;
            if (resultCode == RESULT_OK) {
                if (data != null && data.getClipData() != null) {
                    ClipData clip = data.getClipData();
                    result = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) result[i] = clip.getItemAt(i).getUri();
                } else if (data != null && data.getData() != null) {
                    result = new Uri[]{data.getData()};
                } else if (cameraUri != null) {
                    result = new Uri[]{cameraUri};
                    usedCamera = true;
                }
            }
            pendingFileCallback.onReceiveValue(result);
            pendingFileCallback = null;
            pendingCameraUri = null;
            if (cameraUri != null) {
                if (usedCamera) scheduleUriDeletion(cameraUri, 2 * 60 * 1000L);
                else getContentResolver().delete(cameraUri, null, null);
            }
            return;
        }

        if (requestCode == REQUEST_CREATE_DOCUMENT) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingDownloadBytes != null) {
                try (OutputStream output = getContentResolver().openOutputStream(data.getData())) {
                    if (output == null) throw new IOException("No output stream");
                    output.write(pendingDownloadBytes);
                    toast("Saved " + pendingDownloadName);
                } catch (IOException error) {
                    toast("Could not save that file");
                }
            }
            pendingDownloadBytes = null;
            pendingDownloadMime = null;
            pendingDownloadName = null;
        }
    }

    /* ---------------- Native bridge operations ---------------- */
    void shareBase64(String base64, String mimeType, String filename, String text) {
        runOnUiThread(() -> {
            if (!isTrustedPage()) return;
            try {
                byte[] bytes = decodeBase64(base64);
                File file = CaptureFileProvider.newFile(this, safeName(filename, "keshtrack-share.png"));
                try (FileOutputStream output = new FileOutputStream(file)) { output.write(bytes); }
                Uri uri = CaptureFileProvider.uriForFile(this, file);
                Intent send = new Intent(Intent.ACTION_SEND)
                        .setType(safeMime(mimeType))
                        .putExtra(Intent.EXTRA_STREAM, uri)
                        .putExtra(Intent.EXTRA_TEXT, text == null ? "" : text)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        .setClipData(ClipData.newRawUri("KeshTrack report", uri));
                startActivity(Intent.createChooser(send, "Share KeshTrack report"));
                scheduleUriDeletion(uri, 10 * 60 * 1000L);
            } catch (Exception error) {
                toast("Could not share that report");
            }
        });
    }

    void downloadBase64(String base64, String mimeType, String filename) {
        runOnUiThread(() -> {
            if (!isTrustedPage()) return;
            try {
                pendingDownloadBytes = decodeBase64(base64);
                pendingDownloadMime = safeMime(mimeType);
                pendingDownloadName = safeName(filename, "keshtrack-export");
                Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(pendingDownloadMime)
                        .putExtra(Intent.EXTRA_TITLE, pendingDownloadName);
                startActivityForResult(create, REQUEST_CREATE_DOCUMENT);
            } catch (Exception error) {
                toast("Could not prepare that download");
            }
        });
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    void printHtml(String html) {
        runOnUiThread(() -> {
            if (!isTrustedPage()) return;
            if (printWebView != null) {
                root.removeView(printWebView);
                printWebView.destroy();
            }
            printWebView = new WebView(this);
            printWebView.setVisibility(android.view.View.INVISIBLE);
            printWebView.getSettings().setJavaScriptEnabled(false);
            root.addView(printWebView, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            printWebView.setWebViewClient(new android.webkit.WebViewClient() {
                @Override public void onPageFinished(WebView view, String url) {
                    PrintManager manager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    if (manager != null) {
                        manager.print("KeshTrack Progress Report",
                                view.createPrintDocumentAdapter("KeshTrack Progress Report"), null);
                    }
                }
            });
            printWebView.loadDataWithBaseURL(AppWebViewClient.APP_ORIGIN, html, "text/html", "UTF-8", null);
        });
    }

    void scheduleReminder(long dueAt) {
        runOnUiThread(() -> {
            if (!isTrustedPage()) return;
            ReminderScheduler.schedule(this, dueAt);
            if (android.os.Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATION_PERMISSION);
            }
        });
    }

    void cancelReminder() {
        runOnUiThread(() -> {
            if (isTrustedPage()) ReminderScheduler.cancel(this);
        });
    }

    void clearPrivateFiles() {
        runOnUiThread(() -> {
            if (isTrustedPage()) CaptureFileProvider.clearFiles(this);
        });
    }

    private void scheduleUriDeletion(Uri uri, long delayMillis) {
        new Handler(Looper.getMainLooper()).postDelayed(
                () -> getContentResolver().delete(uri, null, null), delayMillis);
    }

    private static byte[] decodeBase64(String value) {
        if (value == null) throw new IllegalArgumentException("Missing data");
        int comma = value.indexOf(',');
        String raw = comma >= 0 ? value.substring(comma + 1) : value;
        return Base64.decode(raw, Base64.DEFAULT);
    }

    private static String safeMime(String mime) {
        return mime != null && mime.matches("[A-Za-z0-9.+-]+/[A-Za-z0-9.+-]+") ? mime : "application/octet-stream";
    }

    private static String safeName(String name, String fallback) {
        if (name == null || name.trim().isEmpty()) return fallback;
        String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
        return safe.isEmpty() ? fallback : safe;
    }

    private void toast(String message) {
        runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_SHORT).show());
    }

    private final class KeshTrackChromeClient extends WebChromeClient {
        @Override public void onPermissionRequest(PermissionRequest request) {
            runOnUiThread(() -> handleWebPermission(request));
        }

        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            return showFileChooser(callback, params);
        }
    }
}
