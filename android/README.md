# KeshTrack Android

Native Android packaging for the KeshTrack application. It uses a hardened Android `WebView` shell around the same web code used by the PWA, while supplying native Android integrations where embedded WebView APIs are incomplete.

For the remaining work on another Windows, macOS, or Linux computer—including SDK setup, debug compilation, device acceptance testing, release signing, Play Console preparation, troubleshooting, and handoff completion criteria—follow [`HANDOFF.md`](./HANDOFF.md).

## Requirements

- Android Studio with JDK 17
- Android SDK Platform 35
- Android SDK Build-Tools 35.x
- Android 8.0 (API 26) or newer device/emulator
- Internet on the first Gradle sync and first MediaPipe ML analysis

The project uses Gradle Wrapper 8.11.1 and Android Gradle Plugin 8.9.2.

## Build and run in Android Studio

1. Clone the repository.
2. In Android Studio, choose **Open** and select the repository's `android/` directory.
3. Accept installation of Android SDK Platform 35 if prompted.
4. Let Gradle sync finish.
5. Connect an Android device with USB debugging enabled, or start an emulator.
6. Select the `app` configuration and press **Run**.

The Gradle build copies the current root web runtime (`index.html`, CSS, JS, manifest, service worker, and icons) into generated Android assets automatically. Do not copy or edit a second version under `android/app/src/main/assets`.

## Command-line debug APK

With `ANDROID_HOME` configured:

```bash
cd android
./gradlew assembleDebug
```

APK output:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Install it with:

```bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

## Signed release APK / Play Store AAB

### Android Studio (recommended)

1. Choose **Build → Generate Signed App Bundle or APK**.
2. Select **Android App Bundle** for Play Store, or **APK** for direct distribution.
3. Create/select a private keystore and complete the release wizard.
4. Never commit the keystore or passwords. Common keystore extensions are gitignored.

### Command line

Add signing values outside source control (for example in `~/.gradle/gradle.properties`), then configure a release signing block locally. Build:

```bash
./gradlew bundleRelease     # Play Store AAB
./gradlew assembleRelease   # Release APK
```

Unsigned/minified release output can still be produced by Gradle, but it cannot be installed or published until signed.

## Native integrations

- **Trusted local origin:** bundled files load as `https://appassets.androidplatform.net/web/…`, not insecure `file://` URLs.
- **Camera:** runtime `CAMERA` permission plus WebView video permission for the live alignment overlay.
- **Photo/backup picker:** Android system document picker; no broad storage permission.
- **Device camera fallback:** custom private `ContentProvider` supplies the camera output URI.
- **Share:** report PNG is written to private cache and sent through the Android Sharesheet.
- **Downloads:** JSON backups use Android's Create Document flow.
- **PDF:** report HTML uses Android `PrintManager`, where users can choose **Save as PDF**.
- **Reminders:** `AlarmManager` + notification channel; Android 13+ asks for notification permission. Schedule is restored after reboot/app update.
- **Back:** closes settings/about first, returns Capture/Result/Progress to Home, then exits.
- **Lifecycle:** backgrounding the Activity stops the web camera stream.

## Network and offline behavior

The app UI and heuristic analysis are bundled and work offline immediately. MediaPipe's pinned JS/WASM/model are downloaded from jsDelivr and Google Storage on first use; if unavailable, KeshTrack automatically uses its local deterministic analysis. The PWA service worker is intentionally disabled inside the Android package because native assets already provide the offline shell.

Encrypted cloud sync uses the user-supplied HTTPS endpoint. That endpoint must allow:

- Origin: `https://appassets.androidplatform.net`
- Methods: `GET`, `PUT`, `OPTIONS`
- Header: `Content-Type: application/json`

Cleartext HTTP is disabled.

## Permissions

| Permission | Why |
|---|---|
| `INTERNET` | MediaPipe model/runtime and optional encrypted cloud sync |
| `CAMERA` | Live aligned photo capture |
| `POST_NOTIFICATIONS` | Monthly reminders on Android 13+ |
| `RECEIVE_BOOT_COMPLETED` | Restore an enabled reminder after restart |

No contacts, location, microphone, biometric, or broad media/storage permission is requested.

## Privacy

Web data remains in the app's private WebView profile. Android Auto Backup is disabled because history contains photo thumbnails and health answers. Uninstalling or clearing app storage removes local KeshTrack data; use JSON backup or encrypted sync first if it should be retained.
