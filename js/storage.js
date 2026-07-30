/* ============================================================
   storage.js — local-first persistence for KeshTrack
   Entries + downscaled photo thumbnails, all in localStorage.
   No backend, no login. Data never leaves the device.
   ============================================================ */

const Store = (() => {
  const KEY = 'keshtrack.entries.v1';
  const REMINDER_KEY = 'keshtrack.reminders.v1';
  const SYNC_KEY = 'keshtrack.sync.v1';
  const SCHEMA_VERSION = 1;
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

  function clearAll() {
    localStorage.removeItem(KEY);
    localStorage.removeItem(REMINDER_KEY);
    localStorage.removeItem(SYNC_KEY);
    localStorage.removeItem('keshtrack.seen');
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

  function getSyncSettings() {
    try {
      return JSON.parse(localStorage.getItem(SYNC_KEY)) || {
        endpoint: '', hasPassphrase: false, lastSyncedAt: null, deviceId: null,
      };
    } catch (_) {
      return { endpoint: '', hasPassphrase: false, lastSyncedAt: null, deviceId: null };
    }
  }

  function saveSyncSettings(settings) {
    localStorage.setItem(SYNC_KEY, JSON.stringify(settings));
    return settings;
  }

  /** Replace the whole entry list (used by restore/sync). */
  function replaceAll(entries) {
    _persist(Array.isArray(entries) ? entries : []);
  }

  /**
   * Merge external entries into local, de-duplicating by id.
   * Last-write-wins on collisions (higher ts, then higher updatedAt).
   * Returns { added, updated, total }.
   */
  function mergeEntries(incoming) {
    if (!Array.isArray(incoming)) return { added: 0, updated: 0, total: all().length };
    const byId = new Map();
    all().forEach((e) => byId.set(e.id, e));
    let added = 0, updated = 0;

    incoming.forEach((remote) => {
      if (!remote || !remote.id) return;
      const local = byId.get(remote.id);
      if (!local) { byId.set(remote.id, remote); added++; return; }
      const remoteStamp = remote.updatedAt || remote.ts || 0;
      const localStamp = local.updatedAt || local.ts || 0;
      if (remoteStamp > localStamp) { byId.set(remote.id, remote); updated++; }
    });

    const merged = Array.from(byId.values()).sort((a, b) => a.ts - b.ts);
    _persist(merged);
    return { added, updated, total: merged.length };
  }

  /** Serialize everything into a portable, versioned payload. */
  function exportData() {
    return {
      app: 'KeshTrack',
      schema: SCHEMA_VERSION,
      exportedAt: Date.now(),
      entries: all(),
      reminders: getReminderSettings(),
    };
  }

  /**
   * Import a payload. mode 'merge' (default) or 'replace'.
   * Returns { ok, added, updated, total } or throws on bad data.
   */
  function importData(payload, mode = 'merge') {
    if (!payload || payload.app !== 'KeshTrack' || !Array.isArray(payload.entries)) {
      throw new Error('This file is not a valid KeshTrack backup.');
    }
    let result;
    if (mode === 'replace') {
      replaceAll(payload.entries);
      result = { added: payload.entries.length, updated: 0, total: payload.entries.length };
    } else {
      result = mergeEntries(payload.entries);
    }
    if (payload.reminders && typeof payload.reminders === 'object') {
      // keep whichever schedule is further in the future
      const current = getReminderSettings();
      if ((payload.reminders.nextDueAt || 0) > (current.nextDueAt || 0)) {
        saveReminderSettings({ ...current, ...payload.reminders });
      }
    }
    return { ok: true, ...result };
  }

  function newId() {
    return 'e_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  return {
    all, allDesc, latest, save, remove, clear, clearAll, processImage, processVideoFrame, newId,
    getReminderSettings, saveReminderSettings, getSyncSettings, saveSyncSettings,
    replaceAll, mergeEntries, exportData, importData, SCHEMA_VERSION, THUMB_SIZE,
  };
})();
