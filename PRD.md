# KeshTrack — Product Requirements Document (PRD)

| | |
|---|---|
| **Product** | KeshTrack — AI-assisted hair health analysis & progress tracking |
| **Document owner** | Product |
| **Status** | v1.3 prototype (native Android app + complete PWA feature set) |
| **Last updated** | 30 July 2026 |
| **Platform (MVP)** | Native Android app (API 26+) plus installable mobile-first PWA; shared HTML/CSS/JS runtime |

---

## 1. Overview

### 1.1 Summary
KeshTrack helps anyone experiencing hair thinning or loss to **understand, monitor, and act on** their hair health. Users take a photo of their scalp/hairline, answer a short check-in, and receive an instant **Hair Score (0–100)**, an estimated **thinning stage**, and a **personalized plan**. Over time, the app charts their progress with photo comparisons and score trends.

The core promise: **turn an invisible, anxiety-inducing problem into something measurable and actionable — privately, and for free.**

### 1.2 Problem statement
Hair loss affects a large share of adults worldwide, yet most people:
- Don't know if what they're seeing is normal shedding or real loss.
- Have no objective, consistent way to track whether it's getting worse or better.
- Waste money on random products with no baseline to measure results against.
- Feel embarrassed to consult a doctor early, when treatment is most effective.

Existing solutions are either expensive clinic consultations, product-selling funnels with limited transparency, or generic content with no personalization or tracking.

### 1.3 Vision
Become the trusted "personal hair health companion" — the first thing someone opens when they notice hair changes, and the tool they use monthly to stay on top of it. Analysis and tracking are the wedge; consultations, guided routines, and products are the long-term expansion.

### 1.4 Goals & non-goals

**Goals (MVP)**
- Deliver an instant, consistent, explainable hair assessment from a photo + short questionnaire.
- Let users track progress over time with charts and photo comparisons.
- Provide safe, personalized, non-prescriptive guidance.
- Work fully offline, privately, with no signup friction.

**Non-goals (MVP)**
- Medical diagnosis or prescribing medication.
- Selling products or booking doctor consultations (future phase).
- Social/community features.
- Multi-user accounts or cloud sync.

---

## 2. Target users & personas

### 2.1 Market
Adults (primarily 18–50) noticing hair thinning or loss, of any gender, hair color, or ethnicity. Mobile-first, price-sensitive, privacy-conscious. Android-dominant in emerging markets; iOS relevant globally.

### 2.2 Personas

**Persona A — "Early Worrier" (Rahul, 27)**
Just started seeing more hair on his pillow and a receding hairline. Anxious, googling constantly, doesn't know if it's serious. Wants reassurance + a clear yes/no on whether to act.
- *Need:* Fast assessment, plain-language explanation, "what do I do now?"

**Persona B — "Active Tracker" (Meera, 34)**
Post-partum shedding; started a routine and wants to know if it's working.
- *Need:* Objective before/after tracking, trend line, consistency reminders.

**Persona C — "Long-term Manager" (Sanjay, 46)**
Knows he has pattern loss; on a treatment; wants to monitor and preserve.
- *Need:* Reliable monthly monitoring, stage tracking, early warning of change.

---

## 3. User stories

**Assessment**
- As a user, I can take or upload a photo of my hairline/crown so the app can analyze it.
- As a user, I answer a few quick questions so my assessment is personalized.
- As a user, I get a clear Hair Score, stage, and explanation of what was measured.
- As a user, I get specific, safe tips based on my situation.

**Tracking**
- As a user, I can save a check-in to my private timeline.
- As a user, I can see my score trend over time on a chart.
- As a user, I can compare my first and latest photos side by side.
- As a user, I can delete any check-in.

**Trust & privacy**
- As a user, I understand this is not medical advice.
- As a user, I know my photos/data never leave my device.

---

## 4. Functional requirements

### 4.1 Onboarding & disclaimer
- **FR-1:** On first launch, show an About/disclaimer sheet stating: purpose, "not medical advice," and "data stays on device." User must acknowledge once.
- **FR-2:** Disclaimer re-accessible any time via the header info button.

### 4.2 Photo capture
- **FR-3:** User can capture via device camera or select from gallery.
- **FR-4:** Show guidance for consistent tracking (same area, good light, dry hair).
- **FR-5:** User selects the area: **Hairline / Crown / Overall**.
- **FR-6:** Image is downscaled and center-cropped to a square thumbnail for storage and analysis.
- **FR-6a:** Live camera mode displays a region-specific guide while framing the photo.
- **FR-6b:** When available, show an adjustable overlay of the latest saved photo from the same region for consistent alignment.
- **FR-6c:** Preserve native device-camera and gallery fallbacks when live camera access is unavailable.

### 4.3 Questionnaire
- **FR-7:** Present a short questionnaire (8 questions): age group, daily shedding, family history, duration of thinning, scalp condition, stress/sleep, diet quality, water hardness.
- **FR-8:** All questions must be answered before analysis is enabled; show progress (e.g. "3/8").

### 4.4 Analysis engine
- **FR-9:** Perform real image processing to compute: **coverage**, **texture/fullness**, **evenness/uniformity**, blended into a **photo density score**.
- **FR-10:** The texture metric must be robust across hair colors (black, brown, blonde, grey) and skin tones.
- **FR-11:** Combine photo density (65%) with questionnaire-derived risk (35%) into a final **Hair Score (1–99)**.
- **FR-12:** Map score to a **band** (Excellent / Good / Fair / Needs attention) and an estimated **Stage (1–6)** referencing standard scales (Norwood–Hamilton / Ludwig), kept generic and inclusive.
- **FR-13:** Show a transparent breakdown of what was measured (no black box).
- **FR-14:** The analysis interface must be modular, use the pretrained MediaPipe hair-segmentation model as its primary engine, and automatically use the deterministic heuristic when ML is unavailable.
- **FR-14a:** Display which analysis engine produced each result and persist that engine with the check-in.

### 4.5 Personalized plan
- **FR-15:** Generate tips based on score + answers (e.g. protein/iron, dandruff shampoo, hard-water rinse, stress/sleep, sun protection).
- **FR-16:** When signs warrant, advise consulting a dermatologist; never prescribe medication, only mention treatments exist and require a doctor.

### 4.6 Save & track
- **FR-17:** User can save an assessment as a dated check-in with its photo thumbnail, score, stage, band, metrics, and answers.
- **FR-18:** User can discard an assessment without saving.

### 4.7 Progress view
- **FR-19:** Show a **trend chart** of Hair Score over time.
- **FR-20:** Show **before/after** comparison (first vs latest photo + scores).
- **FR-21:** Show a **timeline** list of all check-ins with thumbnail, date, area, band, stage, score.
- **FR-22:** User can delete individual check-ins (with confirmation).

### 4.8 Home dashboard
- **FR-23:** Show latest Hair Score (ring), number of check-ins, current stage, and trend vs previous check-in.
- **FR-24:** Show top personalized tips.
- **FR-25:** Empty state prompting the first check-in.

### 4.9 Installation, offline use & reminders
- **FR-26:** The web app is installable (PWA) with standard + maskable icons, standalone display, and an in-app install prompt (with iOS "Add to Home Screen" guidance).
- **FR-27:** A service worker caches the app shell so the app loads and runs offline after first load; MediaPipe runtime/model are runtime-cached for offline ML on later visits.
- **FR-28:** Users can enable an opt-in **monthly** reminder tied to their last check-in date (calendar-month arithmetic with end-of-month clamping).
- **FR-29:** With notification permission granted, show a device notification when due; always show an in-app "due now" state on Home regardless of permission.
- **FR-30:** Reminders re-schedule automatically after each saved check-in. Notification tap opens the app directly into the capture flow.

### 4.10 Photo quality auto-check
- **FR-31:** After a photo is added, automatically assess brightness, contrast, sharpness/blur, and shadow/highlight clipping and show a pass/warn/fail banner with a plain-language fix.
- **FR-32:** Store a lightweight quality summary (level + score) with each saved check-in.

### 4.11 Report, export & sync
- **FR-33:** Generate a shareable summary image; use the Web Share API where available, otherwise download it.
- **FR-34:** Generate a printable report (save as PDF) listing check-in history and latest guidance.
- **FR-35:** Download a full JSON backup and restore it (merge or replace) on any device — fully offline.
- **FR-36:** Optional cloud sync to a user-configured GET/PUT URL. Data is encrypted client-side (AES-GCM, PBKDF2-derived key) before upload; the host stores only ciphertext.
- **FR-37:** Sync merges remote and local by entry id (last-write-wins) so no device loses check-ins; sync runs on demand and best-effort after each save.
- **FR-38:** Provide a "delete all local data" control.

### 4.12 Native Android application
- **FR-39:** Package KeshTrack as a native Android application supporting Android 8.0 (API 26) and newer.
- **FR-40:** Bundle the complete app shell for immediate offline use and load it from a secure local HTTPS origin rather than `file://`.
- **FR-41:** Integrate Android runtime camera permission, live WebView video capture, system image/document picker, and device-camera fallback without broad storage permission.
- **FR-42:** Use native Android Sharesheet, Create Document, and Print Manager for report sharing, backup download, and Save-as-PDF.
- **FR-43:** Schedule reboot-safe monthly notifications through Android AlarmManager; request notification permission on Android 13+ and deep-link notification taps to Capture.
- **FR-44:** Android Back closes sheets/dialogs, then returns non-Home app views to Home before exiting.
- **FR-45:** Stop the active camera stream when the Activity backgrounds and restore WebView state across configuration/process recreation.
- **FR-46:** Keep web assets single-source: the Android Gradle build copies selected root web files into generated APK assets.

---

## 5. Non-functional requirements

| Area | Requirement |
|---|---|
| **Privacy** | All photos and data stored locally (localStorage/IndexedDB). No network transmission of user images in MVP. Clear disclosure. |
| **Performance** | Analysis completes in < 1.5s on a mid-range phone. First paint < 1s on 3G. |
| **Offline** | App shell fully functional offline after first load (installed PWA). ML runtime/model runtime-cached; heuristic fallback covers offline-first analysis. |
| **Accessibility** | Legible contrast, tap targets ≥ 44px, semantic labels/ARIA on interactive elements. |
| **Compatibility** | Native Android 8.0+ (API 26–35 target) plus modern mobile browsers (Chrome/Safari/Firefox). Web camera/service worker require HTTPS or localhost. |
| **Android security** | No cleartext HTTP, no broad storage permission, strict local-origin navigation, private ContentProvider exports, Android Auto Backup disabled for health/photo data. |
| **Footprint** | No bundled runtime dependencies; MediaPipe ML runtime/model loaded on demand from a pinned CDN and cached. Static assets deployable to any static host. |
| **Data safety** | Graceful handling of storage quota (trim oldest photo data, never crash). |
| **Consistency** | Same photo + answers must always yield the same score (deterministic). |

---

## 6. UX & design

### 6.1 Information architecture
- **Home** — score ring, stats, tips, primary CTA.
- **Capture** — photo + area + questionnaire → Analyze.
- **Result** — score, band, stage, breakdown, plan → Save/Discard.
- **Progress** — trend chart, compare, timeline.
- Persistent **bottom nav** (Home / + New Check-in / Progress) + header with brand and info.

### 6.2 Design principles
- Clean, calm, medical-adjacent but friendly (teal palette).
- Mobile-first, single-column, thumb-reachable actions.
- Transparency over magic — always explain the score.
- Reduce anxiety: encouraging, non-judgmental tone.

### 6.3 Key flows
1. **First-time:** Open → disclaimer → Home (empty) → New Check-in → photo → area → questions → Analyze → Result → Save → Progress.
2. **Returning:** Open → Home (latest score + trend) → New Check-in → … → Progress (updated chart).

---

## 7. Technical architecture (MVP)

- **Stack:** Shared static HTML + CSS + vanilla JS runtime. Web deployment is buildless; native Android uses a Java/Gradle WebView shell.
- **Android shell (`android/`):**
  - Java Activity + hardened WebView; min API 26, compile/target API 35.
  - Root runtime files are copied into generated APK assets by Gradle, preserving one source of truth.
  - Assets are served at `https://appassets.androidplatform.net/web/…` through a strict asset interceptor; cleartext and `file://` access are disabled.
  - Native JS bridge handles share/download/print and reminder scheduling only while the trusted app origin is loaded.
  - AlarmManager/receivers provide reboot-safe reminders; a private ContentProvider handles camera and Sharesheet files.
  - The embedded Android shell skips redundant PWA installation/service-worker behavior; bundled assets provide offline startup.
- **Web modules:**
  - `storage.js` — persistence (localStorage), reminder settings, image/video processing to thumbnail + pixel buffer (shared square crop).
  - `analysis.js` — questionnaire schema, deterministic image analysis (coverage/texture/uniformity), scoring, stage estimation, tips. Serves as the **fallback engine**.
  - `ml.js` — MediaPipe hair-segmentation adapter (primary engine); returns the same metric contract and falls back to `analysis.js` on any failure.
  - `app.js` — view routing, live-camera capture + alignment overlay/ghost, async analysis, results, progress, install prompt, and reminders.
  - `sw.js` — service worker: app-shell + ML runtime caching, notification click, best-effort periodic reminder.
  - `styles.css` / `index.html` / `manifest.webmanifest` / `icons/` — UI, PWA metadata, icons.
- **Primary analysis:** Google MediaPipe Tasks Vision **Selfie Multiclass** segmentation (pinned CDN), run on-device; the hair-class mask drives coverage, region-limited texture, and grid uniformity. Photos are not uploaded.
- **Fallback analysis:** Deterministic brightness-relative coverage, Sobel-lite texture, and grid uniformity — used automatically when ML can't load (e.g. offline first run). The engine used is shown on the result and stored per check-in.

---

## 8. Analytics & success metrics

> Note: analytics require an opt-in and a backend; not in MVP. Defined here for planning.

**North Star:** Number of users completing ≥ 2 check-ins within 60 days (proves the tracking loop works).

| Metric | Target (post-launch) |
|---|---|
| Activation: complete 1st analysis | ≥ 70% of new users |
| Retention: ≥ 2 check-ins in 60 days | ≥ 30% |
| Monthly re-engagement | ≥ 25% return within 30 days |
| Assessment completion rate | ≥ 85% (photo + all questions) |
| Median time to first result | < 90 seconds |

---

## 9. Risks & mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Heuristic accuracy limited vs real ML | Medium | Position as "estimate/self-tracking," keep engine modular for ML upgrade, emphasize relative trend over absolute score. |
| Users treat it as medical diagnosis | High | Prominent, repeated disclaimers; steer to dermatologist for treatment. |
| Inconsistent photos skew trend | Medium | Capture guidance; area selection; future: auto-alignment/quality checks. |
| Privacy concerns | High | Local-only storage in MVP; explicit disclosure; no image upload. |
| Storage quota limits | Low | Thumbnail downscaling; graceful trimming. |
| Diverse hair/skin fairness | High | Color-agnostic texture metric weighted highest; test across tones. |

---

## 10. Release plan

### Phase 1 — MVP
Photo analysis + questionnaire + score/stage + personalized tips + progress tracking (chart, compare, timeline), local-only, disclaimer. **Status: complete.**

### Phase 2 — Retention & polish
- PWA install + offline caching. **Done.**
- Monthly check-in reminders / notifications. **Done.**
- Improved photo guidance — live-camera alignment overlay + previous-photo ghost. **Done.**
- Photo quality / lighting auto-check. **Done.**
- Export/share progress report (share image, printable PDF, JSON backup/restore). **Done.**

### Phase 3 — Intelligence & sync
- On-device ML analysis via MediaPipe hair segmentation, with heuristic fallback. **Done.**
- Optional end-to-end encrypted cloud sync to a user-configured endpoint. **Done** (managed accounts/hosted backend still pending).
- Custom-trained hair-loss model + calibration against clinical labels. *Pending (needs dataset).*
- Trend insights and predictions. *Pending.*

### Phase 4 — Ecosystem (business)
- Dermatologist tele-consult integration.
- Personalized routine builder + reminders.
- Curated products / subscription commerce.

---

## 11. Open questions
- Which markets/languages to prioritize for localization first?
- Cloud sync: opt-in from Phase 2, or hold until accounts (Phase 3)?
- Monetization sequencing — ads vs premium tracking vs commerce vs consults?
- What clinical validation is needed before making stronger accuracy claims?
- Regulatory posture (wellness vs medical device) per target market?

---

## 12. Appendix

### 12.1 Scoring model
- **Coverage source** — MediaPipe hair-class pixel share (primary) or brightness-relative estimate (fallback).
- **Photo density** = `texture·0.5 + coverage·0.35 + uniformity·0.15`
- **Questionnaire risk** normalized 0–1 from weighted option risks.
- **Hair Score** = `density·0.65 + (1 − risk)·100·0.35`, clamped 1–99.
- **Bands:** ≥80 Excellent · ≥65 Good · ≥48 Fair · else Needs attention.
- **Stage (1–6):** derived from Hair Score thresholds, annotated with the selected area.

### 12.2 Glossary
- **Coverage** — share of frame occupied by hair (brightness-relative).
- **Texture** — fine edge/detail density; color-agnostic fullness proxy.
- **Uniformity** — evenness of coverage across the frame (inverse of patchiness).
- **Stage** — generic thinning stage referencing Norwood–Hamilton / Ludwig scales.

---

*This document describes the KeshTrack MVP prototype and its intended evolution. It is a living document and will be updated as the product matures.*
