# KeshTrack 🧑‍🦱

**AI-assisted hair health analysis & progress tracking — for everyone.**

KeshTrack turns hair loss from an invisible worry into something you can measure and act on. Take a photo, answer a few quick questions, and get an instant **Hair Score**, an estimated thinning **stage**, and a **personalized plan** — then track your progress over time with charts and before/after photos.

Everything runs **locally in your browser**. No signup, no backend, no data leaves your device.

---

## ✨ Features

- **Real photo analysis** — actual pixel processing estimates hair *coverage*, *texture/fullness* (works across black, brown, blonde & grey hair), and *evenness*.
- **Personalized check-in** — 8 quick questions (age, shedding, family history, scalp, stress/sleep, diet, water hardness…) refine your result.
- **Hair Score (0–100)** + band (Excellent → Needs attention) + estimated **Stage 1–6**.
- **Personalized plan** — safe, practical, non-prescriptive tips.
- **Progress tracking** — score trend chart, before/after photo comparison, full timeline.
- **Private & offline** — data stored locally; includes a clear "not medical advice" disclaimer.

---

## 🚀 Run it locally

No build step, no dependencies. Just serve the folder over HTTP (camera capture needs `https` or `localhost`):

```bash
# Python
python3 -m http.server 8099

# or Node
npx serve .
```

Then open <http://localhost:8099> on your phone or desktop browser.

---

## 🌐 Deploy free (GitHub Pages)

1. Go to **Settings → Pages** in this repo.
2. Set **Source** to `Deploy from a branch`, branch `main`, folder `/ (root)`.
3. Save — your app goes live at `https://ankiiverma2-design.github.io/KeshTrack/`.

---

## 🗂️ Project structure

```
index.html        # app shell + views (Home / Capture / Result / Progress)
styles.css        # mobile-first design system
js/
  storage.js      # local storage + image → thumbnail/pixels
  analysis.js     # analysis engine (modular — swap in an ML model later)
  app.js          # UI controller & routing
PRD.md            # full product requirements document
```

---

## 🧠 How the analysis works

The MVP uses a **transparent, rule-based engine** (not a black box, not random):

- **Coverage** — share of the frame that is hair (brightness-relative).
- **Texture** — fine edge/detail density via a Sobel-lite gradient; colour-agnostic proxy for fullness.
- **Uniformity** — how evenly hair is distributed (inverse of patchiness).

These blend into a photo density score, which is combined with your questionnaire answers into the final Hair Score. The engine is intentionally **modular** so it can be replaced with a trained ML model or vision API without changing the rest of the app. See [`PRD.md`](./PRD.md) for the full model and roadmap.

---

## ⚠️ Disclaimer

KeshTrack is a **self-tracking wellness tool**, not a medical device. Scores are automated estimates. For diagnosis or treatment (e.g. minoxidil, finasteride), please consult a qualified dermatologist.

---

*Built as an MVP prototype. Roadmap: PWA install + reminders → ML-based analysis → dermatologist consults & routines. See the [PRD](./PRD.md).*
