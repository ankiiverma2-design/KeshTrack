/* ============================================================
   ml.js — on-device MediaPipe hair-segmentation adapter

   Primary path: Google's pretrained Selfie Multiclass model, whose
   category mask includes a dedicated hair class. Inference runs in
   the browser; the photo is never uploaded. If the model/runtime is
   unavailable (including first use while offline), this adapter
   automatically falls back to Analysis.analyzeImage().
   ============================================================ */

const HairML = (() => {
  const VERSION = '0.10.22-rc.20250304';
  const MODULE_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/+esm`;
  const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
  const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
  const HAIR_CLASS_FALLBACK = 1;

  let segmenterPromise = null;
  let lastStatus = 'idle';

  function getStatus() { return lastStatus; }

  async function createSegmenter(delegate) {
    const visionModule = await import(MODULE_URL);
    const { FilesetResolver, ImageSegmenter } = visionModule;
    const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
    return ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: 'IMAGE',
      outputCategoryMask: true,
      outputConfidenceMasks: false,
    });
  }

  async function init() {
    if (segmenterPromise) return segmenterPromise;
    lastStatus = 'loading';
    segmenterPromise = (async () => {
      try {
        const segmenter = await createSegmenter('GPU');
        lastStatus = 'ready';
        return segmenter;
      } catch (gpuError) {
        console.warn('MediaPipe GPU initialization failed; trying CPU.', gpuError);
        try {
          const segmenter = await createSegmenter('CPU');
          lastStatus = 'ready';
          return segmenter;
        } catch (cpuError) {
          lastStatus = 'unavailable';
          segmenterPromise = null;
          throw cpuError;
        }
      }
    })();
    return segmenterPromise;
  }

  async function analyze(imageData) {
    try {
      const segmenter = await init();
      const canvas = document.createElement('canvas');
      canvas.width = imageData.width;
      canvas.height = imageData.height;
      canvas.getContext('2d').putImageData(imageData, 0, 0);

      const result = segmenter.segment(canvas);
      if (!result.categoryMask) throw new Error('MediaPipe returned no category mask');

      const mask = result.categoryMask.getAsUint8Array();
      const maskWidth = result.categoryMask.width || imageData.width;
      const maskHeight = result.categoryMask.height || imageData.height;
      const labels = typeof segmenter.getLabels === 'function' ? segmenter.getLabels() : [];
      const hairClass = findHairClass(labels);
      const metrics = metricsFromMask(imageData, mask, maskWidth, maskHeight, hairClass);

      result.categoryMask.close();
      if (!validMetrics(metrics)) throw new Error('MediaPipe produced invalid metrics');
      lastStatus = 'ready';
      return { ...metrics, engine: 'mediapipe', engineLabel: 'MediaPipe Hair ML' };
    } catch (error) {
      console.warn('Hair ML unavailable; using the offline heuristic.', error);
      lastStatus = 'fallback';
      return {
        ...Analysis.analyzeImage(imageData),
        engine: 'heuristic',
        engineLabel: 'Offline image analysis',
      };
    }
  }

  function findHairClass(labels) {
    const index = labels.findIndex((label) => String(label).toLowerCase().includes('hair'));
    return index >= 0 ? index : HAIR_CLASS_FALLBACK;
  }

  function metricsFromMask(imageData, mask, maskWidth, maskHeight, hairClass) {
    const { data, width: W, height: H } = imageData;
    const N = W * H;
    const hair = new Uint8Array(N);
    let hairCount = 0;

    for (let y = 0; y < H; y++) {
      const my = Math.min(maskHeight - 1, Math.floor(y * maskHeight / H));
      for (let x = 0; x < W; x++) {
        const mx = Math.min(maskWidth - 1, Math.floor(x * maskWidth / W));
        const isHair = mask[my * maskWidth + mx] === hairClass ? 1 : 0;
        hair[y * W + x] = isHair;
        hairCount += isHair;
      }
    }

    if (hairCount < N * 0.005) throw new Error('No usable hair region detected');
    const coverage = hairCount / N * 100;

    const lum = new Float32Array(N);
    for (let i = 0, p = 0; i < N; i++, p += 4) {
      lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    }

    let gradSum = 0;
    let gradCount = 0;
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (!hair[i]) continue;
        const gx = lum[i - 1] - lum[i + 1];
        const gy = lum[i - W] - lum[i + W];
        gradSum += Math.sqrt(gx * gx + gy * gy);
        gradCount++;
      }
    }
    const texture = clamp(((gradCount ? gradSum / gradCount : 0) / 28) * 100, 0, 100);

    const GRID = 6;
    const cellCoverage = [];
    const cw = Math.floor(W / GRID);
    const ch = Math.floor(H / GRID);
    for (let gy = 0; gy < GRID; gy++) {
      for (let gx = 0; gx < GRID; gx++) {
        let count = 0;
        let total = 0;
        for (let y = gy * ch; y < Math.min(H, (gy + 1) * ch); y++) {
          for (let x = gx * cw; x < Math.min(W, (gx + 1) * cw); x++) {
            count += hair[y * W + x];
            total++;
          }
        }
        cellCoverage.push(total ? count / total : 0);
      }
    }
    const mean = cellCoverage.reduce((a, b) => a + b, 0) / cellCoverage.length;
    const variance = cellCoverage.reduce((sum, value) => sum + (value - mean) ** 2, 0) / cellCoverage.length;
    const uniformity = 100 - clamp(Math.sqrt(variance) * 260, 0, 100);
    const density = clamp(texture * 0.5 + coverage * 0.35 + uniformity * 0.15, 0, 100);

    return {
      coverage: Math.round(coverage),
      texture: Math.round(texture),
      uniformity: Math.round(uniformity),
      density: Math.round(density),
    };
  }

  function validMetrics(metrics) {
    return ['coverage', 'texture', 'uniformity', 'density']
      .every((key) => Number.isFinite(metrics[key]) && metrics[key] >= 0 && metrics[key] <= 100);
  }

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  return { init, analyze, getStatus, metricsFromMask };
})();
