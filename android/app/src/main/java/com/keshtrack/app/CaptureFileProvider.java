package com.keshtrack.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.UriMatcher;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

/**
 * Minimal, app-private content provider for camera output and share files.
 * Avoids broad storage permission and external dependencies.
 */
public final class CaptureFileProvider extends ContentProvider {
    private static final int FILE = 1;
    private static final UriMatcher MATCHER = new UriMatcher(UriMatcher.NO_MATCH);

    @Override
    public boolean onCreate() {
        Context context = contextOrThrow();
        MATCHER.addURI(context.getPackageName() + ".files", "files/*", FILE);
        ensureDirectory(context);
        return true;
    }

    public static Uri uriForFile(Context context, File file) throws IOException {
        File base = ensureDirectory(context).getCanonicalFile();
        File canonical = file.getCanonicalFile();
        if (!canonical.getParentFile().equals(base)) {
            throw new SecurityException("File must be inside the KeshTrack share directory");
        }
        return new Uri.Builder()
                .scheme("content")
                .authority(context.getPackageName() + ".files")
                .appendPath("files")
                .appendPath(canonical.getName())
                .build();
    }

    public static File newFile(Context context, String requestedName) throws IOException {
        String safe = requestedName == null ? "keshtrack-file" : requestedName.replaceAll("[^A-Za-z0-9._-]", "_");
        if (safe.isEmpty()) safe = "keshtrack-file";
        return new File(ensureDirectory(context), safe).getCanonicalFile();
    }

    public static void clearFiles(Context context) {
        File directory = ensureDirectory(context);
        File[] files = directory.listFiles();
        if (files == null) return;
        for (File file : files) {
            if (file.isFile()) file.delete();
        }
    }

    private static File ensureDirectory(Context context) {
        File directory = new File(context.getCacheDir(), "shared");
        if (!directory.exists() && !directory.mkdirs()) {
            throw new IllegalStateException("Could not create private share directory");
        }
        return directory;
    }

    private Context contextOrThrow() {
        Context context = getContext();
        if (context == null) throw new IllegalStateException("Provider has no context");
        return context;
    }

    private File resolve(Uri uri) throws FileNotFoundException {
        if (MATCHER.match(uri) != FILE) throw new FileNotFoundException("Unknown URI");
        String name = uri.getLastPathSegment();
        if (name == null || name.contains("/") || name.contains("..")) throw new FileNotFoundException("Invalid file");
        try {
            File base = ensureDirectory(contextOrThrow()).getCanonicalFile();
            File file = new File(base, name).getCanonicalFile();
            if (!file.getParentFile().equals(base)) throw new FileNotFoundException("Outside provider root");
            return file;
        } catch (IOException error) {
            throw new FileNotFoundException(error.getMessage());
        }
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        int flags = mode.contains("w")
                ? ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE | ParcelFileDescriptor.MODE_WRITE_ONLY
                : ParcelFileDescriptor.MODE_READ_ONLY;
        return ParcelFileDescriptor.open(resolve(uri), flags);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        try {
            File file = resolve(uri);
            MatrixCursor cursor = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
            cursor.addRow(new Object[]{file.getName(), file.length()});
            return cursor;
        } catch (FileNotFoundException error) {
            return new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        }
    }

    @Override public String getType(Uri uri) {
        String name = uri.getLastPathSegment();
        if (name == null) return "application/octet-stream";
        String lower = name.toLowerCase();
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".pdf")) return "application/pdf";
        return "application/octet-stream";
    }

    @Override public int delete(Uri uri, String selection, String[] selectionArgs) {
        try { return resolve(uri).delete() ? 1 : 0; } catch (FileNotFoundException error) { return 0; }
    }
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { return 0; }
}
