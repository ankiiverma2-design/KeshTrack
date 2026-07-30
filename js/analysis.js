/* ============================================================
   analysis.js — KeshTrack hair analysis engine
   ------------------------------------------------------------
   This is a TRANSPARENT, rule-based engine (not a black box and
   not random). It does real image processing on the photo:

     1. COVERAGE  — fraction of the frame occupied by hair,
                    estimated by comparing pixel brightness to the
                    brightest (scalp/skin) reference region.
     2. TEXTURE   — fine edge/detail density. Hair produces lots of
                    high-frequency texture; exposed scalp is smooth.
                    This metric is independent of hair colour, so it
                    works for black, brown, blonde and grey hair.
     3. UNIFORMITY— how evenly hair is distributed (patchiness).

   These are blended into a photo density score, then adjusted by
   the questionnaire to give a final Hair Score (0–100), an
   estimated thinning Stage, and a personalized plan.

   >>> Designed as a drop-in interface: replace `analyzeImage()`
       with a trained ML model / vision API later; everything
       downstream stays the same. <<<
   ============================================================ */

const Analysis = (() => {

  /* ---------------- Questionnaire schema ---------------- */
  const QUESTIONS = [
    {
      id: 'age',
      text: 'Your age group',
      options: [
        { v: 'u25', label: 'Under 25', risk: 0 },
        { v: '25-35', label: '25–35', risk: 4 },
        { v: '35-45', label: '35–45', risk: 8 },
        { v: 'o45', label: '45+', risk: 12 },
      ],
    },
    {
      id: 'shedding',
      text: 'Hair you notice shedding daily (comb, pillow, shower)',
      options: [
        { v: 'low', label: 'Barely any', risk: 0 },
        { v: 'mod', label: 'A moderate amount', risk: 8 },
        { v: 'high', label: 'A lot / clumps', risk: 16 },
      ],
    },
    {
      id: 'family',
      text: 'Family history of hair loss / baldness',
      options: [
        { v: 'none', label: 'None', risk: 0 },
        { v: 'one', label: 'One side', risk: 7 },
        { v: 'both', label: 'Both sides', risk: 13 },
      ],
    },
    {
      id: 'duration',
      text: 'How long have you noticed thinning?',
      options: [
        { v: 'no', label: 'Not really thinning', risk: 0 },
        { v: 'lt1', label: 'Under a year', risk: 6 },
        { v: '1-3', label: '1–3 years', risk: 11 },
        { v: 'gt3', label: 'Over 3 years', risk: 16 },
      ],
    },
    {
      id: 'scalp',
      text: 'Your scalp usually feels…',
      options: [
        { v: 'normal', label: 'Normal', risk: 0 },
        { v: 'oily', label: 'Oily', risk: 4 },
        { v: 'dry', label: 'Dry / flaky', risk: 5 },
        { v: 'itchy', label: 'Itchy / dandruff', risk: 7 },
      ],
    },
    {
      id: 'lifestyle',
      text: 'Stress & sleep lately',
      options: [
        { v: 'good', label: 'Rested & calm', risk: 0 },
        { v: 'ok', label: 'So-so', risk: 4 },
        { v: 'bad', label: 'Stressed / poor sleep', risk: 9 },
      ],
    },
    {
      id: 'diet',
      text: 'Protein & iron-rich foods in your diet',
      options: [
        { v: 'good', label: 'Plenty', risk: 0 },
        { v: 'some', label: 'Some', risk: 5 },
        { v: 'low', label: 'Rarely', risk: 10 },
      ],
    },
    {
      id: 'water',
      text: 'Water you wash with',
      options: [
        { v: 'soft', label: 'Soft', risk: 0 },
        { v: 'unknown', label: 'Not sure', risk: 3 },
        { v: 'hard', label: 'Hard water', risk: 6 },
      ],
    },
  ];

  /* ============================================================
     IMAGE ANALYSIS — real pixel processing
     input: ImageData (RGBA, square). output: metrics 0..100
     ============================================================ */
  function analyzeImage(imageData) {
    const { data, width: W, height: H } = imageData;

    // grayscale luminance buffer
    const N = W * H;
    const lum = new Float32Array(N);
    for (let i = 0, p = 0; i < N; i++, p += 4) {
      lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }

    // --- brightness reference (scalp/skin ~ brightest areas) ---
    // Use the 90th percentile brightness as "bare scalp" reference.
    const sorted = Float32Array.from(lum).sort();
    const bright = sorted[Math.floor(N * 0.90)] || 1;
    const dark = sorted[Math.floor(N * 0.10)] || 0;
    const spread = Math.max(1, bright - dark);

    // --- COVERAGE: pixels notably darker than scalp reference = hair ---
    // Adaptive threshold relative to the frame's own brightness range.
    const thresh = bright - spread * 0.35;
    let hairPx = 0;
    for (let i = 0; i < N; i++) if (lum[i] < thresh) hairPx++;
    let coverage = (hairPx / N) * 100;

    // --- TEXTURE: mean gradient magnitude (Sobel-lite), colour-agnostic ---
    let gradSum = 0, gradCount = 0;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const gx = lum[i - 1] - lum[i + 1];
        const gy = lum[i - W] - lum[i + W];
        gradSum += Math.sqrt(gx * gx + gy * gy);
        gradCount++;
      }
    }
    const meanGrad = gradSum / gradCount;          // ~0..60 typical
    let texture = clamp((meanGrad / 28) * 100, 0, 100);

    // --- UNIFORMITY: how consistent hair coverage is across a grid ---
    // Low variance across cells = evenly covered; high = patchy.
    const GRID = 6;
    const cellCover = [];
    const cw = Math.floor(W / GRID), ch = Math.floor(H / GRID);
    for (let gy = 0; gy < GRID; gy++) {
      for (let gx = 0; gx < GRID; gx++) {
        let c = 0, t = 0;
        for (let y = gy * ch; y < (gy + 1) * ch; y++) {
          for (let x = gx * cw; x < (gx + 1) * cw; x++) {
            if (lum[y * W + x] < thresh) c++;
            t++;
          }
        }
        cellCover.push(t ? c / t : 0);
      }
    }
    const mean = cellCover.reduce((a, b) => a + b, 0) / cellCover.length;
    const variance = cellCover.reduce((a, b) => a + (b - mean) ** 2, 0) / cellCover.length;
    const patchiness = clamp(Math.sqrt(variance) * 260, 0, 100);
    const uniformity = 100 - patchiness;

    // --- Blend into a photo-based density score ---
    // Texture is the most colour-robust signal, so weight it highest.
    const density = clamp(
      texture * 0.5 + coverage * 0.35 + uniformity * 0.15,
      0, 100
    );

    return {
      coverage: Math.round(coverage),
      texture: Math.round(texture),
      uniformity: Math.round(uniformity),
      density: Math.round(density),
    };
  }

  /* ============================================================
     SCORING — blend photo density with questionnaire
     ============================================================ */
  function score(imageMetrics, answers, region) {
    // total questionnaire risk (0..~90 max) → normalize to a penalty
    let risk = 0;
    for (const q of QUESTIONS) {
      const a = answers[q.id];
      const opt = q.options.find((o) => o.v === a);
      if (opt) risk += opt.risk;
    }
    const maxRisk = QUESTIONS.reduce(
      (s, q) => s + Math.max(...q.options.map((o) => o.risk)), 0);
    const riskPct = maxRisk ? (risk / maxRisk) : 0; // 0..1

    // Photo density carries 65% of the signal, questionnaire 35%.
    const photoComponent = imageMetrics.density;
    const questionnaireComponent = (1 - riskPct) * 100;
    let hairScore = photoComponent * 0.65 + questionnaireComponent * 0.35;
    hairScore = Math.round(clamp(hairScore, 1, 99));

    const band = scoreBand(hairScore);
    const stage = estimateStage(hairScore, region);
    const tips = buildTips(hairScore, answers, region);

    return {
      hairScore,
      band,
      stage,
      tips,
      metrics: imageMetrics,
      riskPct: Math.round(riskPct * 100),
    };
  }

  function scoreBand(s) {
    if (s >= 80) return { label: 'Excellent', color: '#22c55e' };
    if (s >= 65) return { label: 'Good', color: '#14b8a6' };
    if (s >= 48) return { label: 'Fair', color: '#f59e0b' };
    return { label: 'Needs attention', color: '#ef4444' };
  }

  // Loose mapping to a thinning stage (references Norwood–Hamilton /
  // Ludwig scales but kept generic & inclusive).
  function estimateStage(s, region) {
    let stage;
    if (s >= 85) stage = 1;
    else if (s >= 72) stage = 2;
    else if (s >= 60) stage = 3;
    else if (s >= 48) stage = 4;
    else if (s >= 35) stage = 5;
    else stage = 6;
    const desc = {
      1: 'Minimal / no visible thinning',
      2: 'Very early thinning',
      3: 'Mild thinning',
      4: 'Moderate thinning',
      5: 'Noticeable thinning',
      6: 'Advanced thinning',
    }[stage];
    const where = region === 'crown' ? ' at the crown'
      : region === 'hairline' ? ' along the hairline' : '';
    return { stage, text: `Stage ${stage}/6 — ${desc}${where}` };
  }

  /* ============================================================
     PERSONALIZED PLAN
     ============================================================ */
  function buildTips(s, a, region) {
    const tips = [];

    // Score-driven headline guidance
    if (s < 48) {
      tips.push(['🩺', 'Your estimate suggests noticeable thinning. Consider seeing a dermatologist — treatments like minoxidil are most effective when started early. Only a doctor should prescribe medication.']);
    } else if (s < 65) {
      tips.push(['⏱️', 'Early signs are worth acting on now. Consistency over 3–6 months matters more than any single product.']);
    } else {
      tips.push(['✅', 'Your hair looks healthy. Keep tracking monthly so you catch any changes early.']);
    }

    // Answer-driven, universal tips
    if (a.shedding === 'high') tips.push(['🔬', 'Heavy shedding can come from stress, illness, crash diets or low iron/thyroid. If it persists over 2–3 months, get a blood panel (ferritin, thyroid, vitamin D).']);
    if (a.family === 'both' || a.family === 'one') tips.push(['🧬', 'A family history points to pattern hair loss, which is treatable but progressive. Earlier action gives better results.']);
    if (a.scalp === 'itchy') tips.push(['🧴', 'For dandruff/itch, a ketoconazole or zinc-pyrithione shampoo 2× a week can calm the scalp — a healthier scalp holds hair better.']);
    if (a.scalp === 'oily') tips.push(['💧', 'Wash every 1–2 days with a gentle shampoo to manage oil without stripping the scalp.']);
    if (a.scalp === 'dry') tips.push(['🌿', 'Hydrate a dry, flaky scalp and avoid very hot water when washing.']);
    if (a.diet === 'low' || a.diet === 'some') tips.push(['🍳', 'Hair is mostly protein. Aim for adequate protein (eggs, dal, paneer, chicken, fish, soy) plus iron and zinc daily.']);
    if (a.lifestyle === 'bad') tips.push(['😴', 'Chronic stress and poor sleep push hair into shedding. Prioritise 7–8 hours of sleep and stress relief — it genuinely helps.']);
    if (a.water === 'hard') tips.push(['🚿', 'Hard water leaves mineral buildup that can make hair brittle. Try a shower filter or a final rinse with filtered/RO water.']);
    if (a.age === 'o45') tips.push(['🎯', 'Some thinning is natural with age. Focus on keeping the hair you have healthy and well-nourished.']);

    // Universal good habits
    tips.push(['🧢', 'Avoid tight hairstyles, harsh chemical treatments and excessive heat styling — traction and damage add up over time.']);
    tips.push(['☀️', 'Protect your scalp from prolonged sun exposure.']);

    // De-dup + cap
    return tips.slice(0, 7).map(([ico, text]) => ({ ico, text }));
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  return { QUESTIONS, analyzeImage, score };
})();
