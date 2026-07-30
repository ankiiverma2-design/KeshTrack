package com.keshtrack.app;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Serves bundled assets from a trustworthy HTTPS origin and blocks origin escape. */
final class AppWebViewClient extends WebViewClient {
    static final String APP_HOST = "appassets.androidplatform.net";
    static final String APP_ORIGIN = "https://" + APP_HOST;
    static final String APP_URL = APP_ORIGIN + "/web/index.html";

    private final MainActivity activity;

    AppWebViewClient(MainActivity activity) {
        this.activity = activity;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!"https".equals(uri.getScheme()) || !APP_HOST.equals(uri.getHost())) return null;
        return assetResponse(activity, uri);
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (APP_HOST.equals(uri.getHost()) && "https".equals(uri.getScheme())) return false;
        if (!request.isForMainFrame()) return false;
        String scheme = uri.getScheme();
        if ("https".equals(scheme) || "http".equals(scheme) || "mailto".equals(scheme)) {
            try { activity.startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (Exception ignored) {}
        }
        return true;
    }

    @Override
    public void onPageFinished(WebView view, String url) {
        super.onPageFinished(view, url);
        if (url != null && url.startsWith(APP_ORIGIN + "/web/")) activity.onAppPageFinished();
    }

    private static WebResourceResponse assetResponse(Context context, Uri uri) {
        String path = Uri.decode(uri.getPath() == null ? "" : uri.getPath());
        if (!path.startsWith("/web/")) return error(404, "Not found");
        path = path.substring(1); // assets contain web/...
        if (path.contains("..") || path.contains("\\") || path.endsWith("/")) return error(403, "Forbidden");
        try {
            InputStream stream = context.getAssets().open(path);
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            if (path.endsWith("index.html")) {
                headers.put("Content-Security-Policy",
                        "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net 'wasm-unsafe-eval'; "
                                + "connect-src 'self' https:; img-src 'self' data: blob: content:; "
                                + "media-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
                                + "worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'self'");
            }
            return new WebResourceResponse(
                    mime(path), isText(path) ? "UTF-8" : null,
                    200, "OK", headers, stream);
        } catch (FileNotFoundException error) {
            return error(404, "Not found");
        } catch (IOException error) {
            return error(500, "Could not read app asset");
        }
    }

    private static WebResourceResponse error(int code, String message) {
        return new WebResourceResponse(
                "text/plain", "UTF-8", code, message,
                Collections.emptyMap(),
                new ByteArrayInputStream(message.getBytes(StandardCharsets.UTF_8)));
    }

    private static boolean isText(String path) {
        String lower = path.toLowerCase(Locale.US);
        return lower.endsWith(".html") || lower.endsWith(".css") || lower.endsWith(".js")
                || lower.endsWith(".json") || lower.endsWith(".webmanifest") || lower.endsWith(".svg");
    }

    private static String mime(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }
}
