# KeshTrack

**Private, AI-assisted hair-health analysis and progress tracking for everyone.**

KeshTrack turns hair loss from an invisible worry into something measurable. Take a consistently aligned photo, answer a short check-in, and receive a Hair Score, an estimated thinning stage, and a personalized plan. Save monthly check-ins to compare photos and follow your trend.

Photos and health answers remain on the device. The MediaPipe model runs locally in the browser; KeshTrack does not upload user photos.

## Features

- **On-device Hair ML:** Google's MediaPipe Selfie Multiclass segmentation model identifies hair pixels locally and estimates coverage, texture/fullness, uniformity, and density.
- **Automatic offline fallback:** if the ML runtime or model is unavailable, the original deterministic image-analysis engine runs instead.
- **Consistent photo alignment:** live-camera guide for hairline, crown, or overall photos, with an optional adjustable ghost of the previous photo from the same region.
- **Personalized check-in:** eight questions covering shedding, family history, scalp, stress/sleep, diet, and water hardness.
- **Progress tracking:** score chart, first/latest photo comparison, and a complete check-in timeline.
- **Installable PWA:** home-screen installation, app icons, standalone display, and offline app-shell caching.
- **Monthly reminders:** opt-in in-app reminders and device notifications, with best-effort Periodic Background Sync where browsers support it.
- **Photo quality auto-check:** every photo is scored for brightness, contrast, sharpness/blur, and clipping, with plain-language fixes before you analyze.
- **Shareable progress report:** one-tap share of a summary image (Web Share on Android), a printable PDF report, and JSON backup/restore.
- **Encrypted cloud sync (optional):** point the app at any GET/PUT storage URL; data is AES-GCM encrypted in the browser (PBKDF2 key) before upload, so the host only stores ciphertext. Merge is last-write-wins by id across devices.
- **Private by default:** no account or backend; thumbnails, answers, scores, and reminder settings stay local.

## Native Android app

A native Android project is included in [`android/`](./android). It packages the same KeshTrack web runtime and adds native camera/file permissions, Android Sharesheet, Save-as-PDF printing, document backup/restore, reboot-safe monthly notifications, lifecycle cleanup, and Android Back navigation.

**Supported:** Android 8.0 (API 26) and newer. See [`android/README.md`](./android/README.md) for Android Studio setup, debug APK, signed release APK, and Play Store AAB instructions. Use the [`Android continuation checklist`](./android/HANDOFF.md) when moving the project to another Windows, macOS, or Linux development computer for compilation, device testing, signing, and store release.

```bash
cd android
./gradlew assembleDebug
```

The debug APK is created at `android/app/build/outputs/apk/debug/app-debug.apk`.

## Run as a web app

There is no build step. Serve the repository over HTTP because the service worker, notifications, and camera require `localhost` or HTTPS:

```bash
python3 -m http.server 8099
```

Open <http://localhost:8099>.

## Deploy with GitHub Pages

1. Open **Settings → Pages** in the repository.
2. Choose **Deploy from a branch**.
3. Select branch `main`, folder `/ (root)`, and save.
4. Open <https://ankiiverma2-design.github.io/KeshTrack/>.

On Android/desktop Chromium, use the in-app Install card or browser install button. On iPhone/iPad Safari, use **Share → Add to Home Screen**.

## Project structure

```text
index.html             App shell and four views
styles.css             Mobile-first design system and alignment overlays
manifest.webmanifest   PWA metadata and icons
sw.js                  Offline cache, notification click, periodic reminder support
icons/                 Standard, maskable, Apple touch, and favicon PNGs
js/
  storage.js           Local persistence, export/import/merge, and image/video cropping
  analysis.js          Questionnaire, scoring, tips, and heuristic fallback
  quality.js           Photo brightness/contrast/sharpness/clipping auto-check
  ml.js                MediaPipe hair-segmentation adapter
  report.js            Share image, printable PDF report, JSON backup/restore
  sync.js              Optional end-to-end encrypted cloud sync (Web Crypto)
  app.js               UI, live camera, installation, reminders, report, sync
PRD.md                 Full product requirements document
tools/gen-icons.js     Zero-dependency icon generator
android/               Native Android Studio/Gradle project (bundles root web files at build time)
```

## How analysis works

### Primary: MediaPipe Hair ML

On the first online analysis, the app downloads the pinned MediaPipe Tasks Vision runtime and pretrained Selfie Multiclass model. Inference then runs on-device. The model's hair category mask supplies hair coverage and limits texture measurements to the detected hair region. Grid variance provides uniformity.

### Fallback: deterministic image processing

When the model cannot load—for example, the first analysis is attempted offline—the app measures brightness-relative coverage, Sobel-style texture, and grid uniformity. The result screen states which engine produced the result.

For either engine:

```text
photo density = texture × 0.50 + coverage × 0.35 + uniformity × 0.15
hair score    = photo density × 0.65 + questionnaire health component × 0.35
```

The service worker runtime-caches MediaPipe assets after they are fetched, so ML can work offline on later visits. The local app shell and heuristic fallback work offline after PWA installation/first load.

## Reminder limitations

KeshTrack always shows a due reminder when the app is opened. Device notifications require user permission. Browser-only apps cannot guarantee an exact notification while fully closed without a push backend; supported Chromium installations also use Periodic Background Sync on a browser-controlled schedule.

## Privacy and medical disclaimer

- Photos are processed locally and are never uploaded by KeshTrack.
- The app contacts jsDelivr and Google Storage only to download the pinned ML runtime/model.
- KeshTrack is a wellness self-tracking tool, **not a medical device**.
- Scores and stages are estimates, not diagnoses. Consult a qualified dermatologist for diagnosis or treatment.

See [`PRD.md`](./PRD.md) for complete requirements, architecture, risks, and roadmap.
