/* ============================================================
   storage.js — local-first persistence for KeshTrack
   Entries + downscaled photo thumbnails, all in localStorage.
   No backend, no login. Data never leaves the device.
   ============================================================ */

const Store = (() => {
  const KEY = 'keshtrack.entries.v1';
  const THUMB_SIZE = 256; // px, square — keeps localStorage small

  /** Read all entries (newest last). */
  function all() {
    try {
      return JSON.parse(localStorage.getItem(KEY)) || [];
    } catch (e) {
      console.warn('Store read failed', e);
      return [];
    }
  }

  /** Entries sorted newest-first for display. */
  function allDesc() {
    return all().slice().sort((a, b) => b.ts - a.ts);
  }

  function latest() {
    const list = all();
    return list.length ? list[list.length - 1] : null;
  }

  function save(entry) {
    const list = all();
    list.push(entry);
    _persist(list);
    return entry;
  }

  function remove(id) {
    _persist(all().filter((e) => e.id !== id));
  }

  function clear() {
    localStorage.removeItem(KEY);
  }

  function _persist(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (e) {
      // Likely quota exceeded — drop oldest photos and retry once.
      console.warn('Persist failed, trimming oldest', e);
      if (list.length > 1) {
        list[0].thumb = null;
        try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (_) {}
      }
    }
  }

  /**
   * Turn a File into a small square JPEG data URL for storage,
   * and also return the ImageData for analysis.
   * Resolves: { thumb, imageData, width, height }
   */
  function processImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);

        // --- Thumbnail (cover-cropped square) ---
        const tc = document.createElement('canvas');
        tc.width = THUMB_SIZE;
        tc.height = THUMB_SIZE;
        const tctx = tc.getContext('2d');
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        tctx.drawImage(img, sx, sy, side, side, 0, 0, THUMB_SIZE, THUMB_SIZE);
        const thumb = tc.toDataURL('image/jpeg', 0.8);

        // --- Analysis buffer (also the square crop, raw pixels) ---
        const imageData = tctx.getImageData(0, 0, THUMB_SIZE, THUMB_SIZE);

        resolve({ thumb, imageData, width: THUMB_SIZE, height: THUMB_SIZE });
      };
      img.onerror = (e) => { URL.revokeObjectURL(url); reject(e); };
      img.src = url;
    });
  }

  function newId() {
    return 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  return { all, allDesc, latest, save, remove, clear, processImage, newId, THUMB_SIZE };
})();
