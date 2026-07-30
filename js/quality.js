/* ============================================================
   quality.js — photo quality & lighting auto-check

   Runs real pixel analysis on the captured frame and warns about
   problems that would make tracking unreliable: too dark / too
   bright, flat lighting, blur (out of focus / motion), and heavy
   clipping. Pure function of ImageData — no DOM, easy to test.
   ============================================================ */

const Quality = (() => {

  /* Tuned for the app's 256x256 square crop. */
  const T = {
    darkMean: 60,
    brightMean: 205,
    lowContrast: 20,
    blurGrad: 6.5,
    underShadow: 0.38, // fraction of near-black pixels
    overHighlight: 0.28, // fraction of near-white pixels
  };

  function check(imageData) {
    const { data, width: W, height: H } = imageData;
    const N = W * H;

    const lum = new Float32Array(N);
    let sum = 0, dark = 0, brightClip = 0;
    for (let i = 0, p = 0; i < N; i++, p += 4) {
      const l = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      lum[i] = l;
      sum += l;
      if (l < 20) dark++;
      if (l > 240) brightClip++;
    }
    const mean = sum / N;

    let varSum = 0;
    for (let i = 0; i < N; i++) varSum += (lum[i] - mean) ** 2;
    const contrast = Math.sqrt(varSum / N);

    // sharpness = mean gradient magnitude (blur -> low)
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
    const sharpness = gradSum / gradCount;
    const shadowFrac = dark / N;
    const highlightFrac = brightClip / N;

    const issues = [];
    let level = 'good';
    const fail = (msg) => { issues.push(msg); level = 'bad'; };
    const warn = (msg) => { issues.push(msg); if (level !== 'bad') level = 'warn'; };

    if (mean < T.darkMean) fail('Too dark — move to brighter, even light.');
    else if (mean > T.brightMean) fail('Too bright / washed out — reduce glare or direct light.');

    if (sharpness < T.blurGrad) fail('Looks blurry — hold steady and let the camera focus.');

    if (contrast < T.lowContrast && level !== 'bad') warn('Flat lighting — add some side light for detail.');
    if (shadowFrac > T.underShadow) warn('Strong shadows — face a soft light source.');
    if (highlightFrac > T.overHighlight) warn('Bright hotspots — avoid direct flash or sun.');

    const score = scoreOf(mean, contrast, sharpness, shadowFrac, highlightFrac);
    const message = issues.length ? issues[0]
      : 'Good photo — clear and well lit. Keep this framing for next time.';

    return {
      level, score, message, issues,
      metrics: {
        brightness: Math.round(mean),
        contrast: Math.round(contrast),
        sharpness: Math.round(sharpness * 10) / 10,
        shadowPct: Math.round(shadowFrac * 100),
        highlightPct: Math.round(highlightFrac * 100),
      },
    };
  }

  function scoreOf(mean, contrast, sharpness, shadowFrac, highlightFrac) {
    const brightnessScore = 100 - Math.min(100, Math.abs(mean - 128) / 128 * 140);
    const contrastScore = Math.min(100, (contrast / 55) * 100);
    const sharpScore = Math.min(100, (sharpness / 22) * 100);
    const clipScore = 100 - Math.min(100, (shadowFrac + highlightFrac) * 160);
    const s = brightnessScore * 0.3 + contrastScore * 0.2 + sharpScore * 0.35 + clipScore * 0.15;
    return Math.max(1, Math.min(100, Math.round(s)));
  }

  return { check };
})();

if (typeof module !== 'undefined') module.exports = Quality;
