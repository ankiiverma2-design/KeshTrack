# KeshTrack Android continuation checklist

Use this checklist to continue the Android build, device validation, signing, and release on a Windows, macOS, or Linux computer. The Android project is in `android/`; the shared web application remains at the repository root.

## Current handoff state

Completed in the repository:

- Native Java Android shell supporting Android 8.0 (API 26) and newer
- Gradle Wrapper 8.11.1, Android Gradle Plugin 8.9.2, and target SDK 35
- Bundled web runtime with native camera, file picker, sharing, backup export, PDF printing, reminders, lifecycle, and Back handling
- Static validation of JavaScript, Java syntax, XML, JSON, Gradle wrapper shell syntax, and Git whitespace

Still required on a computer with the Android SDK:

- Complete a Gradle sync and compile a debug APK
- Run the acceptance checklist on an emulator and at least one physical Android device
- Create and securely retain a release signing key
- Build and test a signed release Android App Bundle (`.aab`)
- Complete store policy, listing, privacy, and staged-release steps if publishing to Google Play

A compiled APK has not yet been produced in the Kiro sandbox because that environment does not include the Android SDK and cannot download the uncached Android Gradle Plugin.

## 1. Get the merged code

First merge the Android pull request on GitHub. On the other computer, clone or update the repository:

```bash
git clone https://github.com/ankiiverma2-design/KeshTrack.git
cd KeshTrack
git switch main
git pull --ff-only
```

If the pull request has not been merged, check out its branch instead:

```bash
git fetch origin feature/android-app
git switch --track origin/feature/android-app
```

Do not edit generated files under `android/app/build/` or `android/app/src/main/assets/`. Gradle copies the root web application into generated Android assets during each build.

## 2. Install the development tools

Install:

1. Android Studio with its bundled JDK, or a separate JDK 17.
2. Android SDK Platform 35.
3. Android SDK Build-Tools 35.x.
4. Android SDK Platform-Tools (`adb`).
5. An API 35 emulator image, plus an API 26–28 image for minimum-version coverage if practical.

In Android Studio, open **SDK Manager** and confirm these components are installed. Then open the repository's `android/` directory as the project. Allow the first Gradle sync to access the internet.

Android Studio normally creates `android/local.properties` with the local SDK path. Do not commit that file.

### Command-line environment

For macOS/Linux, set `ANDROID_HOME` to the SDK directory and add Platform-Tools to `PATH`. A common macOS location is `$HOME/Library/Android/sdk`; a common Linux location is `$HOME/Android/Sdk`.

For Windows, a common SDK location is `%LOCALAPPDATA%\Android\Sdk`. Configure it through Android Studio or the system environment settings.

Verify the setup:

```bash
java -version
adb version
```

Use Java 17 for Gradle if Android Studio does not select it automatically: **Settings/Preferences → Build, Execution, Deployment → Build Tools → Gradle → Gradle JDK**.

## 3. Sync and build a debug APK

From the repository root:

### macOS/Linux

```bash
cd android
./gradlew clean assembleDebug
```

### Windows PowerShell

```powershell
cd android
.\gradlew.bat clean assembleDebug
```

Expected APK:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

Install it on a connected device:

```bash
adb devices
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Alternatively, select the `app` configuration in Android Studio and press **Run**.

## 4. Device acceptance checklist

Test on an API 35 emulator and at least one physical phone. Also test API 26 or another older supported version before release.

### Installation and navigation

- [ ] Fresh installation launches without a crash and shows the KeshTrack home screen.
- [ ] Android Back closes dialogs/settings first, returns feature screens to Home, and then exits.
- [ ] Rotating, backgrounding, and reopening the app does not lose saved check-ins.
- [ ] External HTTPS links open outside the app rather than replacing the trusted app page.

### Camera and analysis

- [ ] Camera permission is requested only when camera functionality is used.
- [ ] Live alignment opens after permission is granted.
- [ ] Denying camera permission leaves gallery selection usable.
- [ ] Device-camera fallback returns the captured image to the app.
- [ ] Gallery selection accepts supported photos and backup restore accepts JSON documents.
- [ ] Brightness, contrast, sharpness, and clipping guidance appears for poor photos.
- [ ] Analysis completes and clearly reports whether MediaPipe or the fallback heuristic ran.
- [ ] Backgrounding the app stops the active camera stream.

### Data, reports, and privacy

- [ ] Saving a check-in updates Progress, comparison photos, chart, and timeline.
- [ ] Report sharing opens the Android Sharesheet and includes the generated image.
- [ ] JSON backup uses Android's Create Document flow and creates a readable file.
- [ ] Restoring that JSON on a fresh install restores the expected data.
- [ ] Print opens Android Print Manager and **Save as PDF** creates a valid PDF.
- [ ] **Delete all data** removes entries, reminders, sync configuration, passphrase state, and native temporary files.
- [ ] App storage is private and no broad storage permission is requested.

### Notifications and reboot

- [ ] On Android 13+, notification permission is requested before native reminders are enabled.
- [ ] Enabling a reminder schedules it; disabling it cancels it.
- [ ] Tapping a KeshTrack notification opens the capture flow.
- [ ] An enabled schedule is restored after a device reboot or app update.

The production reminder is monthly, so developers may temporarily shorten the trigger while testing. Revert any test interval before committing or releasing.

### Network and offline behavior

- [ ] First online ML analysis downloads and runs the MediaPipe assets.
- [ ] With networking disabled, the bundled interface still launches and the deterministic fallback analysis works.
- [ ] Optional encrypted sync works only with an authorized HTTPS test endpoint configured for the documented app origin and CORS methods.
- [ ] No photo is sent to the sync endpoint; inspect network traffic if this is part of release validation.

## 5. Fix build issues without committing machine-specific files

Common checks:

- **SDK location not found:** open the project once in Android Studio or create an uncommitted `android/local.properties` containing `sdk.dir=<your-sdk-path>`.
- **Wrong Java version:** select JDK 17 in Android Studio's Gradle settings or set `JAVA_HOME` to JDK 17.
- **Plugin/dependency download fails:** confirm internet access and proxy settings, then retry Gradle sync. Do not use offline mode for the first sync.
- **No device in `adb devices`:** enable Developer options and USB debugging, accept the phone's authorization prompt, or restart the adb server.
- **Camera unavailable in an emulator:** configure a virtual camera or perform camera acceptance testing on a physical device.

Do not commit `local.properties`, keystores, signing passwords, generated APK/AAB files, `.gradle/`, or `build/` directories.

## 6. Prepare a signed release

Before generating the first production build:

1. Update `versionCode` and `versionName` in `android/app/build.gradle` for every release.
2. Confirm the permanent application ID is `com.keshtrack.app`. Changing it later creates a different Play Store app.
3. Review the app name, adaptive icon, notification icon, colors, and launch theme on real devices.
4. Create a release keystore through **Build → Generate Signed App Bundle or APK** in Android Studio.
5. Store the keystore and passwords in a password manager and a separate secure backup. Losing the upload key can block future updates.
6. Prefer Google Play App Signing when publishing through Google Play.
7. Build an Android App Bundle for Play Store distribution.

Android Studio flow:

1. Select **Build → Generate Signed App Bundle or APK**.
2. Select **Android App Bundle**.
3. Select or create the upload keystore.
4. Select the `release` variant and complete the wizard.

Expected output:

```text
android/app/build/outputs/bundle/release/app-release.aab
```

For direct internal testing, generate a signed release APK and install it on a clean device. Verify that release behavior matches debug behavior before uploading the AAB.

Never commit keystore files, aliases, passwords, or plaintext signing configuration.

## 7. Google Play preparation

Prepare these items outside the code repository:

- App title, short description, full description, category, support email, and website
- Phone screenshots and a 512×512 Play Store icon
- Feature graphic and optional promotional assets
- Public privacy-policy URL describing local photos, health answers, optional encrypted sync, and third-party model downloads
- Data safety declaration matching actual collection, sharing, encryption, and deletion behavior
- Content rating questionnaire and target-audience declaration
- App access instructions, ads declaration, and any health-app policy declarations requested by Play Console
- Internal-testing tester list

Recommended rollout:

1. Upload the signed AAB to **Internal testing**.
2. Resolve automated pre-launch report findings and policy warnings.
3. Test installation/update from Google Play on multiple devices.
4. Promote to a closed test before production.
5. Use a staged production rollout and monitor crashes, ANRs, reviews, and reminder behavior.

KeshTrack must continue to be described as a wellness tracking tool, not a diagnostic medical device. Keep the in-app medical disclaimer and avoid treatment or guaranteed-outcome claims in store text.

## 8. Optional CI follow-up

After one local Android build succeeds, add CI that uses JDK 17 and Android SDK 35 to run at least:

```bash
cd android
./gradlew assembleDebug lint
```

Keep release signing secrets in the CI provider's encrypted secret store. Do not expose them to pull requests from untrusted forks.

## Handoff completion criteria

The Android handoff is complete when:

- [ ] PR is merged and the working copy is based on current `main`.
- [ ] Debug APK compiles successfully with JDK 17 and SDK 35.
- [ ] Acceptance checks pass on an emulator and a physical device.
- [ ] Minimum supported Android behavior has been tested.
- [ ] Signed release APK installs and runs correctly.
- [ ] Release AAB is accepted by Play Console internal testing.
- [ ] Privacy policy, Data safety, listing, and support details are published.
- [ ] Keystore/upload key has a secure backup and is not present in Git.
- [ ] Any discovered issues are recorded before staged production rollout.
