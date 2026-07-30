/* ============================================================
   storage.js — local-first persistence for KeshTrack
   Entries + downscaled photo thumbnails, all in localStorage.
   No backend, no login. Data never leaves the device.
   ============================================================ */

const Store = (() => {
  const KEY = 'keshtrack.entries.v1';
  const REMINDER_KEY = 'keshtrack.reminders.v1';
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

  /** Convert an image/video source into the canonical square crop. */
  function processSource(source) {
    const sourceWidth = source.videoWidth || source.naturalWidth || source.width;
    const sourceHeight = source.videoHeight || source.naturalHeight || source.height;
    if (!sourceWidth || !sourceHeight) throw new Error('Image source has no dimensions');

    const canvas = document.createElement('canvas');
    canvas.width = THUMB_SIZE;
    canvas.height = THUMB_SIZE;
    const ctx = canvas.getContext('2d');
    const side = Math.min(sourceWidth, sourceHeight);
    const sx = (sourceWidth - side) / 2;
    const sy = (sourceHeight - side) / 2;
    ctx.drawImage(source, sx, sy, side, side, 0, 0, THUMB_SIZE, THUMB_SIZE);
    return {
      thumb: canvas.toDataURL('image/jpeg', 0.8),
      imageData: ctx.getImageData(0, 0, THUMB_SIZE, THUMB_SIZE),
      width: THUMB_SIZE,
      height: THUMB_SIZE,
    };
  }

  /** Turn a File into a thumbnail and ImageData for analysis. */
  function processImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        try { resolve(processSource(img)); } catch (error) { reject(error); }
      };
      img.onerror = (error) => { URL.revokeObjectURL(url); reject(error); };
      img.src = url;
    });
  }

  /** Capture the current live-camera frame using the same crop. */
  function processVideoFrame(video) {
    return processSource(video);
  }

  function getReminderSettings() {
    try {
      return JSON.parse(localStorage.getItem(REMINDER_KEY)) || {
        enabled: false,
        nextDueAt: null,
        lastNotifiedAt: null,
      };
    } catch (_) {
      return { enabled: false, nextDueAt: null, lastNotifiedAt: null };
    }
  }

  function saveReminderSettings(settings) {
    localStorage.setItem(REMINDER_KEY, JSON.stringify(settings));
    return settings;
  }

  function newId() {
    return 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  return {
    all, allDesc, latest, save, remove, clear, processImage, processVideoFrame, newId,
    getReminderSettings, saveReminderSettings, THUMB_SIZE,
  };
})();
