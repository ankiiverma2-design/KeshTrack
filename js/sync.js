/* ============================================================
   sync.js — optional end-to-end encrypted cloud sync

   KeshTrack has no backend of its own. Instead you point it at any
   simple storage URL that supports GET (read) and PUT (write) of a
   JSON body — e.g. a personal JSON store, a cloud bucket, or your
   own endpoint. Your data is encrypted IN THE BROWSER with a
   passphrase (AES-GCM, key derived via PBKDF2) before it ever
   leaves the device, so the host only ever stores ciphertext.

   Merge strategy: pull remote -> merge into local (last-write-wins
   by id) -> push the merged result. This keeps every device's
   check-ins without losing data.
   ============================================================ */

const Sync = (() => {
  const PBKDF2_ITERATIONS = 150000;
  const crypto = globalThis.crypto;

  function isConfigured() {
    const s = Store.getSyncSettings();
    return Boolean(s.endpoint && s.passphrase);
  }

  function configure({ endpoint, passphrase }) {
    const current = Store.getSyncSettings();
    const deviceId = current.deviceId || ('d_' + Math.random().toString(36).slice(2, 10));
    Store.saveSyncSettings({
      ...current,
      endpoint: (endpoint || '').trim(),
      passphrase: passphrase || '',
      hasPassphrase: Boolean(passphrase),
      deviceId,
    });
  }

  function disconnect() {
    const current = Store.getSyncSettings();
    Store.saveSyncSettings({ ...current, endpoint: '', passphrase: '', hasPassphrase: false });
  }

  /* ---------------- Crypto helpers ---------------- */
  function toB64(bytes) {
    let bin = '';
    const arr = new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  }
  function fromB64(b64) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  async function deriveKey(passphrase, salt) {
    const material = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encrypt(obj, passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(passphrase, salt);
    const plaintext = new TextEncoder().encode(JSON.stringify(obj));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
    return { v: 1, app: 'KeshTrack', salt: toB64(salt), iv: toB64(iv), ct: toB64(ct) };
  }

  async function decrypt(blob, passphrase) {
    if (!blob || blob.v !== 1 || !blob.ct) throw new Error('Unrecognized encrypted payload');
    const salt = fromB64(blob.salt);
    const iv = fromB64(blob.iv);
    const key = await deriveKey(passphrase, salt);
    let plaintext;
    try {
      plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, fromB64(blob.ct));
    } catch (_) {
      throw new Error('Wrong passphrase, or the cloud data is corrupted.');
    }
    return JSON.parse(new TextDecoder().decode(plaintext));
  }

  /* ---------------- Network ---------------- */
  async function remoteGet(endpoint) {
    let response;
    try {
      response = await fetch(endpoint, { method: 'GET', headers: { Accept: 'application/json' } });
    } catch (_) {
      throw new Error('Could not reach the sync URL. Check the address and your connection.');
    }
    if (response.status === 404) return null;         // nothing stored yet
    if (!response.ok) throw new Error(`Sync read failed (HTTP ${response.status}).`);
    const text = (await response.text()).trim();
    if (!text) return null;
    try { return JSON.parse(text); } catch (_) { throw new Error('Cloud data was not valid JSON.'); }
  }

  async function remotePut(endpoint, blob) {
    let response;
    try {
      response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(blob),
      });
    } catch (_) {
      throw new Error('Could not reach the sync URL to save.');
    }
    if (!response.ok) throw new Error(`Sync write failed (HTTP ${response.status}).`);
  }

  /* ---------------- Public sync ---------------- */
  async function run() {
    const settings = Store.getSyncSettings();
    if (!settings.endpoint) throw new Error('Add a sync URL first.');
    if (!settings.passphrase) throw new Error('Add a passphrase first.');
    if (!crypto || !crypto.subtle) throw new Error('This browser does not support secure sync.');

    let pulled = { added: 0, updated: 0 };
    const remoteBlob = await remoteGet(settings.endpoint);
    if (remoteBlob) {
      const remoteData = await decrypt(remoteBlob, settings.passphrase);
      if (remoteData && Array.isArray(remoteData.entries)) {
        pulled = Store.mergeEntries(remoteData.entries);
      }
    }

    const merged = Store.exportData();
    const encrypted = await encrypt(merged, settings.passphrase);
    await remotePut(settings.endpoint, encrypted);

    const now = Date.now();
    Store.saveSyncSettings({ ...settings, lastSyncedAt: now });
    return { ok: true, pulledNew: pulled.added, pulledUpdated: pulled.updated, total: merged.entries.length, at: now };
  }

  return { isConfigured, configure, disconnect, run, encrypt, decrypt };
})();

if (typeof module !== 'undefined') module.exports = Sync;
