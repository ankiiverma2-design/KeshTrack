/* ============================================================
   app.js — KeshTrack UI controller
   Capture, on-device ML analysis, PWA install, reminders & progress.
   ============================================================ */

(() => {
  'use strict';

  const draft = {
    thumb: null,
    imageData: null,
    region: 'hairline',
    answers: {},
    result: null,
    previousThumb: null,
    ghostEnabled: true,
    cameraStream: null,
    quality: null,
  };

  let deferredInstallPrompt = null;
  let serviceWorkerRegistration = null;
  let reminderTimer = null;

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function isAndroidNative() {
    try { return window.AndroidBridge && window.AndroidBridge.platform() === 'android'; }
    catch (_) { return false; }
  }

  // This event can fire before DOMContentLoaded, so retain it immediately.
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (document.readyState !== 'loading') renderInstallUI();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    renderInstallUI();
    toast('KeshTrack installed ✓');
  });

  /* ---------------- View routing ---------------- */
  function showView(name) {
    if (name !== 'capture') stopCamera();
    $$('.view').forEach((view) => view.classList.remove('active'));
    const view = $('#view-' + name);
    if (view) view.classList.add('active');
    $$('.nav-btn').forEach((button) => button.classList.toggle('active', button.dataset.nav === name));
    window.scrollTo(0, 0);
    if (name === 'home') renderHome();
    if (name === 'progress') renderProgress();
    if (name === 'capture') resetCapture();
  }

  function toast(message) {
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = message;
    document.body.appendChild(node);
    setTimeout(() => node.remove(), 2600);
  }

  /* ============================================================
     PWA INSTALLATION
     ============================================================ */
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  function isIos() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
  }

  function renderInstallUI() {
    const card = $('#pwa-install-card');
    if (!card) return;
    const button = $('#btn-install');
    const copy = $('#pwa-install-copy');

    if (isAndroidNative() || isStandalone()) {
      card.classList.add('hidden');
      return;
    }
    if (deferredInstallPrompt) {
      card.classList.remove('hidden');
      button.classList.remove('hidden');
      button.textContent = 'Install';
      copy.textContent = 'Add it to your home screen for fast, offline access.';
      return;
    }
    if (isIos()) {
      card.classList.remove('hidden');
      button.classList.remove('hidden');
      button.textContent = 'How';
      copy.textContent = 'In Safari, tap Share then “Add to Home Screen”.';
      return;
    }
    card.classList.add('hidden');
  }

  async function installApp() {
    if (!deferredInstallPrompt) {
      if (isIos()) alert('In Safari, tap the Share button, then choose “Add to Home Screen”.');
      return;
    }
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    renderInstallUI();
  }

  async function registerServiceWorker() {
    // The Android package is already an offline shell and schedules native
    // notifications; running a second PWA service worker would add stale caches.
    if (isAndroidNative() || !('serviceWorker' in navigator)) return;
    try {
      serviceWorkerRegistration = await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
      syncReminderToWorker(Store.getReminderSettings());
      registerPeriodicReminder();
      checkReminderDue();
    } catch (error) {
      console.warn('Service worker registration failed', error);
    }
  }

  /* ============================================================
     MONTHLY REMINDERS
     ============================================================ */
  function addCalendarMonth(timestamp) {
    const source = new Date(timestamp);
    const day = source.getDate();
    const target = new Date(source);
    target.setDate(1);
    target.setMonth(target.getMonth() + 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(day, lastDay));
    return target.getTime();
  }

  function renderReminderUI() {
    const card = $('#reminder-card');
    const status = $('#reminder-status');
    const button = $('#btn-enable-reminders');
    if (!card) return;

    const latest = Store.latest();
    const settings = Store.getReminderSettings();
    card.classList.remove('reminder-due');

    if (!latest) {
      status.textContent = 'Enable a reminder after your first check-in.';
      button.textContent = 'Enable';
      button.disabled = true;
      return;
    }

    button.disabled = false;
    if (!settings.enabled) {
      status.textContent = 'Get an in-app and device reminder every month.';
      button.textContent = 'Enable';
      return;
    }

    button.textContent = 'Disable';
    const due = settings.nextDueAt || addCalendarMonth(latest.ts);
    if (Date.now() >= due) {
      status.textContent = 'Your next check-in is due now.';
      card.classList.add('reminder-due');
    } else {
      status.textContent = `Next reminder: ${fmtDate(due)}.`;
    }
  }

  async function toggleReminders() {
    const current = Store.getReminderSettings();
    if (current.enabled) {
      const disabled = { ...current, enabled: false };
      Store.saveReminderSettings(disabled);
      syncReminderToWorker(disabled);
      if (isAndroidNative()) window.AndroidBridge.cancelReminder();
      renderReminderUI();
      toast('Monthly reminders disabled');
      return;
    }

    let permission = isAndroidNative() ? 'native' : 'unsupported';
    if (!isAndroidNative() && 'Notification' in window) {
      permission = Notification.permission;
      if (permission === 'default') permission = await Notification.requestPermission();
    }

    const latest = Store.latest();
    const settings = {
      enabled: true,
      nextDueAt: addCalendarMonth(latest ? latest.ts : Date.now()),
      lastNotifiedAt: null,
      notificationPermission: permission,
    };
    Store.saveReminderSettings(settings);
    syncReminderToWorker(settings);
    if (isAndroidNative()) window.AndroidBridge.scheduleReminder(settings.nextDueAt);
    registerPeriodicReminder();
    renderReminderUI();

    if (isAndroidNative()) toast('Monthly Android reminder enabled ✓');
    else if (permission === 'granted') toast('Monthly notifications enabled ✓');
    else toast('In-app monthly reminder enabled');
  }

  function scheduleNextReminder(anchorTimestamp) {
    const current = Store.getReminderSettings();
    if (!current.enabled) return;
    const updated = {
      ...current,
      nextDueAt: addCalendarMonth(anchorTimestamp),
      lastNotifiedAt: null,
    };
    Store.saveReminderSettings(updated);
    syncReminderToWorker(updated);
    if (isAndroidNative()) window.AndroidBridge.scheduleReminder(updated.nextDueAt);
  }

  function syncReminderToWorker(settings) {
    const worker = serviceWorkerRegistration?.active || navigator.serviceWorker?.controller;
    if (worker) worker.postMessage({ type: 'SCHEDULE_REMINDER', reminder: settings });
  }

  async function registerPeriodicReminder() {
    if (isAndroidNative() || !serviceWorkerRegistration?.periodicSync) return;
    try {
      await serviceWorkerRegistration.periodicSync.register('keshtrack-monthly-checkin', {
        minInterval: 24 * 60 * 60 * 1000,
      });
    } catch (error) {
      // Installation, browser permission, and engagement can gate this API.
      console.info('Periodic background reminders are not available.', error);
    }
  }

  async function checkReminderDue() {
    const settings = Store.getReminderSettings();
    if (!settings.enabled || !settings.nextDueAt || Date.now() < settings.nextDueAt) {
      renderReminderUI();
      return;
    }

    const alreadyNotified = settings.lastNotifiedAt && settings.lastNotifiedAt >= settings.nextDueAt;
    if (!alreadyNotified && 'Notification' in window && Notification.permission === 'granted' && serviceWorkerRegistration) {
      try {
        await serviceWorkerRegistration.showNotification('Time for your KeshTrack check-in', {
          body: 'Take a consistent hair photo and see how your score is changing.',
          icon: './icons/icon-192.png',
          badge: './icons/favicon-32.png',
          tag: 'monthly-check-in',
          data: { url: './index.html?view=capture' },
        });
        settings.lastNotifiedAt = Date.now();
        Store.saveReminderSettings(settings);
        syncReminderToWorker(settings);
      } catch (error) {
        console.warn('Could not show reminder notification', error);
      }
    }
    renderReminderUI();
  }

  /* ============================================================
     HOME
     ============================================================ */
  function renderHome() {
    renderInstallUI();
    renderReminderUI();
    const list = Store.allDesc();
    const empty = $('#home-empty');
    const summary = $('#home-summary');

    if (!list.length) {
      empty.classList.remove('hidden');
      summary.classList.add('hidden');
      setRing('#home-score-ring', '#home-score', 0, true);
      $('#home-tagline').textContent = 'Track your hair health over time.';
      return;
    }

    empty.classList.add('hidden');
    summary.classList.remove('hidden');
    const latest = list[0];
    setRing('#home-score-ring', '#home-score', latest.hairScore);
    $('#home-tagline').textContent = latest.band.label + ' — keep it up!';
    $('#stat-entries').textContent = list.length;
    $('#stat-stage').textContent = latest.stage.stage + '/6';

    const trendEl = $('#stat-trend');
    if (list.length >= 2) {
      const diff = latest.hairScore - list[1].hairScore;
      trendEl.textContent = (diff > 0 ? '▲ +' : diff < 0 ? '▼ ' : '– ') + diff;
      trendEl.style.color = diff > 0 ? 'var(--green)' : diff < 0 ? 'var(--red)' : 'var(--ink-faint)';
    } else {
      trendEl.textContent = 'New';
      trendEl.style.color = 'var(--ink-faint)';
    }

    const tips = $('#home-tips');
    tips.innerHTML = '';
    latest.tips.slice(0, 3).forEach((tip) => tips.appendChild(tipLi(tip)));
  }

  /* ============================================================
     CAPTURE & ALIGNMENT
     ============================================================ */
  function resetCapture() {
    stopCamera();
    draft.thumb = null;
    draft.imageData = null;
    draft.region = 'hairline';
    draft.answers = {};
    draft.result = null;
    draft.ghostEnabled = true;

    const current = $('#photo-current');
    current.removeAttribute('src');
    current.classList.add('hidden');
    $('#photo-placeholder').classList.remove('hidden');
    $('#toggle-ghost').checked = true;
    $('#ghost-opacity').value = '35';
    $('#photo-ghost').style.opacity = '0.35';
    $('#photo-quality').classList.add('hidden');
    draft.quality = null;
    $$('#region-chips .chip').forEach((chip, index) => chip.classList.toggle('active', index === 0));
    updateAlignment('hairline');
    renderQuiz();
    updateAnalyzeState();
  }

  function updateAlignment(region) {
    $('#photo-preview').dataset.region = region;
    $('#alignment-guide .guide-label').textContent = {
      hairline: 'Align your hairline',
      crown: 'Center your crown',
      overall: 'Center your head',
    }[region];
    updateAlignmentGhost(region);
  }

  function updateAlignmentGhost(region) {
    const previous = Store.allDesc().find((entry) => entry.region === region && entry.thumb);
    draft.previousThumb = previous?.thumb || null;
    const ghost = $('#photo-ghost');
    const controls = $('#ghost-controls');
    $('#ghost-region-label').textContent = region;

    if (!draft.previousThumb) {
      ghost.removeAttribute('src');
      ghost.classList.add('hidden');
      controls.classList.add('hidden');
      return;
    }
    ghost.src = draft.previousThumb;
    controls.classList.remove('hidden');
    updateGhostVisibility();
  }

  function updateGhostVisibility() {
    const ghost = $('#photo-ghost');
    ghost.classList.toggle('hidden', !draft.previousThumb || !draft.ghostEnabled);
  }

  function renderQuiz() {
    const container = $('#quiz-container');
    container.innerHTML = '';
    Analysis.QUESTIONS.forEach((question) => {
      const wrap = document.createElement('div');
      wrap.className = 'quiz-q';
      const text = document.createElement('div');
      text.className = 'q-text';
      text.textContent = question.text;
      wrap.appendChild(text);

      const group = document.createElement('div');
      group.className = 'opt-group';
      question.options.forEach((option) => {
        const button = document.createElement('button');
        button.className = 'opt';
        button.textContent = option.label;
        button.addEventListener('click', () => {
          draft.answers[question.id] = option.v;
          group.querySelectorAll('.opt').forEach((item) => item.classList.remove('active'));
          button.classList.add('active');
          updateAnalyzeState();
        });
        group.appendChild(button);
      });
      wrap.appendChild(group);
      container.appendChild(wrap);
    });
  }

  function updateAnalyzeState() {
    const answered = Object.keys(draft.answers).length;
    const ready = draft.imageData && answered >= Analysis.QUESTIONS.length;
    const button = $('#btn-analyze');
    button.disabled = !ready;
    if (!draft.imageData) button.textContent = 'Add a photo to continue';
    else if (answered < Analysis.QUESTIONS.length) {
      button.textContent = `Answer all questions (${answered}/${Analysis.QUESTIONS.length})`;
    } else button.textContent = 'Analyze my hair';
  }

  function setCurrentPhoto(thumb, imageData) {
    draft.thumb = thumb;
    draft.imageData = imageData;
    const current = $('#photo-current');
    current.src = thumb;
    current.classList.remove('hidden');
    $('#photo-placeholder').classList.add('hidden');
    updateGhostVisibility();
    renderQuality(imageData);
    updateAnalyzeState();
  }

  function renderQuality(imageData) {
    const banner = $('#photo-quality');
    try {
      const result = Quality.check(imageData);
      draft.quality = result;
      banner.className = 'photo-quality ' + result.level;
      const icon = result.level === 'good' ? '✓' : result.level === 'warn' ? '!' : '⚠';
      banner.innerHTML = `<span>${icon}</span><span>${result.message}</span><span class="q-score">${result.score}</span>`;
      banner.classList.remove('hidden');
    } catch (error) {
      console.warn('Quality check failed', error);
      banner.classList.add('hidden');
    }
  }

  async function handleFile(file) {
    if (!file) return;
    stopCamera();
    try {
      const processed = await Store.processImage(file);
      setCurrentPhoto(processed.thumb, processed.imageData);
    } catch (error) {
      console.error(error);
      toast('Could not read that image');
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      $('#input-camera').click();
      return;
    }
    stopCamera();
    try {
      const facingMode = draft.region === 'crown' ? 'environment' : 'user';
      draft.cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false,
      });
      const video = $('#camera-video');
      video.srcObject = draft.cameraStream;
      await video.play();
      video.classList.remove('hidden');
      $('#photo-current').classList.add('hidden');
      $('#photo-placeholder').classList.add('hidden');
      $('#camera-controls').classList.remove('hidden');
      $('#photo-actions').classList.add('hidden');
      updateGhostVisibility();
    } catch (error) {
      console.warn('Live camera unavailable', error);
      toast('Live camera unavailable — use device camera or gallery');
    }
  }

  function captureCameraFrame() {
    const video = $('#camera-video');
    if (!video.videoWidth) return;
    try {
      const processed = Store.processVideoFrame(video);
      stopCamera();
      setCurrentPhoto(processed.thumb, processed.imageData);
      toast('Photo captured — check the alignment');
    } catch (error) {
      console.error(error);
      toast('Could not capture that frame');
    }
  }

  function stopCamera() {
    if (draft.cameraStream) {
      draft.cameraStream.getTracks().forEach((track) => track.stop());
      draft.cameraStream = null;
    }
    const video = $('#camera-video');
    if (!video) return;
    video.srcObject = null;
    video.classList.add('hidden');
    $('#camera-controls').classList.add('hidden');
    $('#photo-actions').classList.remove('hidden');
    if (draft.thumb) $('#photo-current').classList.remove('hidden');
    else $('#photo-placeholder').classList.remove('hidden');
  }

  async function runAnalysis() {
    if (!draft.imageData) return;
    const button = $('#btn-analyze');
    button.disabled = true;
    const overlay = document.createElement('div');
    overlay.className = 'analyzing';
    overlay.innerHTML = '<div><div class="spinner"></div><p>Running on-device hair analysis…</p></div>';
    document.body.appendChild(overlay);

    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const metrics = await HairML.analyze(draft.imageData);
      draft.result = Analysis.score(metrics, draft.answers, draft.region);
      renderResult();
      showView('result');
    } catch (error) {
      console.error(error);
      toast('Analysis failed. Please try another photo.');
    } finally {
      overlay.remove();
      button.disabled = false;
    }
  }

  /* ============================================================
     RESULT
     ============================================================ */
  function renderResult() {
    const result = draft.result;
    setRing('#result-score-ring', '#result-score', result.hairScore);
    const badge = $('#result-band');
    badge.textContent = result.band.label;
    badge.style.background = result.band.color;
    $('#result-stage').textContent = result.stage.text;

    const breakdown = $('#result-breakdown');
    breakdown.innerHTML = '';
    [
      ['Hair density (photo)', result.metrics.density],
      ['Coverage', result.metrics.coverage],
      ['Texture / fullness', result.metrics.texture],
      ['Evenness', result.metrics.uniformity],
    ].forEach(([label, value]) => breakdown.appendChild(bar(label, value)));

    const ml = result.metrics.engine === 'mediapipe';
    $('#analysis-engine').textContent = ml
      ? '✦ Analysis engine: MediaPipe Hair ML (on device)'
      : '↻ Analysis engine: offline fallback';

    const tips = $('#result-tips');
    tips.innerHTML = '';
    result.tips.forEach((tip) => tips.appendChild(tipLi(tip)));
  }

  function saveEntry() {
    const result = draft.result;
    const timestamp = Date.now();
    Store.save({
      id: Store.newId(),
      ts: timestamp,
      updatedAt: timestamp,
      thumb: draft.thumb,
      region: draft.region,
      hairScore: result.hairScore,
      band: result.band,
      stage: result.stage,
      metrics: result.metrics,
      analysisEngine: result.metrics.engine || 'heuristic',
      quality: draft.quality ? { level: draft.quality.level, score: draft.quality.score } : null,
      tips: result.tips,
      answers: draft.answers,
    });
    scheduleNextReminder(timestamp);
    toast('Saved to your timeline ✓');
    showView('progress');
    maybeAutoSync();
  }

  async function maybeAutoSync() {
    if (!Sync.isConfigured()) return;
    try {
      await Sync.run();
      renderSyncStatus();
    } catch (error) {
      console.warn('Auto-sync failed', error);
    }
  }

  /* ============================================================
     REPORT & SHARING
     ============================================================ */
  async function shareReport() {
    if (!Store.all().length) { toast('Add a check-in first'); return; }
    try {
      const result = await Report.share();
      if (result.aborted) return;
      if (result.method === 'download') toast('Report image downloaded');
      else if (result.method === 'share-text') toast('Shared — image also downloaded');
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not share the report');
    }
  }

  function printReport() {
    if (!Store.all().length) { toast('Add a check-in first'); return; }
    try {
      Report.openPrintable();
    } catch (error) {
      toast(error.message || 'Could not open the report');
    }
  }

  /* ============================================================
     SETTINGS, BACKUP & SYNC
     ============================================================ */
  function openSettings() {
    const sync = Store.getSyncSettings();
    $('#sync-endpoint').value = sync.endpoint || '';
    $('#sync-passphrase').value = sync.passphrase || '';
    renderSyncStatus();
    $('#settings-sheet').classList.remove('hidden');
  }

  function renderSyncStatus() {
    const status = $('#sync-status');
    const sync = Store.getSyncSettings();
    if (!sync.endpoint || !sync.passphrase) {
      status.className = 'sync-status';
      status.textContent = 'Not connected. Add a URL and passphrase, then Sync now.';
    } else if (sync.lastSyncedAt) {
      status.className = 'sync-status ok';
      status.textContent = `Connected · last synced ${fmtDateTime(sync.lastSyncedAt)}`;
    } else {
      status.className = 'sync-status';
      status.textContent = 'Connected. Tap Sync now to push and pull.';
    }
  }

  function backupData() {
    if (!Store.all().length) { toast('Nothing to back up yet'); return; }
    const result = Report.downloadBackup();
    if (isAndroidNative()) toast(`Choose where to save ${result.count} check-ins…`);
    else toast(`Backup saved (${result.count} check-ins)`);
  }

  async function restoreData(file) {
    if (!file) return;
    try {
      const result = await Report.restoreFromFile(file, 'merge');
      toast(`Restored ✓ (${result.added} new, ${result.updated} updated)`);
      renderHome();
    } catch (error) {
      console.error(error);
      toast(error.message || 'Could not restore that file');
    }
  }

  async function syncNow() {
    const endpoint = $('#sync-endpoint').value.trim();
    const passphrase = $('#sync-passphrase').value;
    if (!endpoint || !passphrase) { toast('Add both a URL and a passphrase'); return; }

    Sync.configure({ endpoint, passphrase });
    const status = $('#sync-status');
    const button = $('#btn-sync-now');
    status.className = 'sync-status busy';
    status.textContent = 'Syncing…';
    button.disabled = true;
    try {
      const result = await Sync.run();
      status.className = 'sync-status ok';
      status.textContent = `Synced ✓ ${result.pulledNew} new pulled · ${result.total} total`;
      renderHome();
    } catch (error) {
      console.error(error);
      status.className = 'sync-status err';
      status.textContent = error.message || 'Sync failed';
    } finally {
      button.disabled = false;
    }
  }

  function disconnectSync() {
    Sync.disconnect();
    $('#sync-passphrase').value = '';
    renderSyncStatus();
    toast('Cloud sync disconnected');
  }

  function clearAllData() {
    if (!confirm('Delete ALL check-ins and settings on this device? This cannot be undone.')) return;
    Store.clearAll();
    syncReminderToWorker({ enabled: false, nextDueAt: null, lastNotifiedAt: null });
    if (isAndroidNative()) {
      window.AndroidBridge.cancelReminder();
      window.AndroidBridge.clearPrivateFiles();
    }
    $('#settings-sheet').classList.add('hidden');
    toast('All local data deleted');
    showView('home');
  }

  function fmtDateTime(ts) {
    return new Date(ts).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  /* ============================================================
     PROGRESS
     ============================================================ */
  function renderProgress() {
    const list = Store.allDesc();
    const empty = $('#progress-empty');
    const content = $('#progress-content');
    if (!list.length) {
      empty.classList.remove('hidden');
      content.classList.add('hidden');
      return;
    }
    empty.classList.add('hidden');
    content.classList.remove('hidden');
    drawChart(list.slice().reverse());
    renderCompare(list);
    renderTimeline(list);
  }

  function drawChart(chrono) {
    const element = $('#chart');
    const W = 320, H = 160, pad = 26;
    if (chrono.length === 1) {
      element.innerHTML = '<p style="color:var(--ink-faint);font-size:13px;text-align:center;padding:20px 0">One check-in so far. Add another to see your trend line.</p>';
    }
    const points = chrono.map((entry, index) => ({
      x: pad + (index * (W - pad * 2)) / Math.max(1, chrono.length - 1),
      y: H - pad - (entry.hairScore / 100) * (H - pad * 2),
      entry,
    }));
    const line = points.map((point, index) => (index ? 'L' : 'M') + point.x.toFixed(1) + ' ' + point.y.toFixed(1)).join(' ');
    const area = `${line} L ${points[points.length - 1].x.toFixed(1)} ${H - pad} L ${points[0].x.toFixed(1)} ${H - pad} Z`;
    const dots = points.map((point) =>
      `<circle class="chart-dot" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="4" />
       <text class="chart-lbl" x="${point.x.toFixed(1)}" y="${(point.y - 9).toFixed(1)}" text-anchor="middle">${point.entry.hairScore}</text>`
    ).join('');
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hair score trend">
      <defs><linearGradient id="grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#14b8a6"/><stop offset="100%" stop-color="#14b8a6" stop-opacity="0"/></linearGradient></defs>
      <line class="chart-axis" x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" />
      <text class="chart-lbl" x="2" y="${pad + 4}">100</text><text class="chart-lbl" x="6" y="${H - pad}">0</text>
      ${chrono.length > 1 ? `<path class="chart-area" d="${area}" /><path class="chart-line" d="${line}" />` : ''}${dots}</svg>`;
    element.innerHTML = (chrono.length === 1 ? element.innerHTML : '') + svg;
  }

  function renderCompare(listDesc) {
    const element = $('#compare');
    if (listDesc.length < 2) {
      element.innerHTML = '<p style="grid-column:1/-1;color:var(--ink-faint);font-size:13px;text-align:center;padding:8px 0">Save at least two check-ins to compare before &amp; after.</p>';
      return;
    }
    element.innerHTML = cmpFig(listDesc[listDesc.length - 1], 'First') + cmpFig(listDesc[0], 'Latest');
  }

  function cmpFig(entry, tag) {
    const image = entry.thumb
      ? `<img src="${entry.thumb}" alt="${tag}" />`
      : '<div class="tl-thumb" style="width:100%;aspect-ratio:1/1;border-radius:var(--radius-sm)"></div>';
    return `<figure>${image}<figcaption>${tag} · <span class="cmp-score">${entry.hairScore}</span><br>${fmtDate(entry.ts)}</figcaption></figure>`;
  }

  function renderTimeline(listDesc) {
    const element = $('#timeline');
    element.innerHTML = '';
    listDesc.forEach((entry) => {
      const item = document.createElement('div');
      item.className = 'tl-item';
      item.innerHTML = `${entry.thumb ? `<img class="tl-thumb" src="${entry.thumb}" alt="" />` : '<div class="tl-thumb"></div>'}
        <div class="tl-body"><div class="tl-date">${fmtDate(entry.ts)}</div>
        <div class="tl-meta">${cap(entry.region)} · ${entry.band.label} · Stage ${entry.stage.stage}/6</div></div>
        <div class="tl-score">${entry.hairScore}</div>
        <button class="tl-del" data-id="${entry.id}" aria-label="Delete">✕</button>`;
      item.querySelector('.tl-del').addEventListener('click', () => {
        if (confirm('Delete this check-in?')) {
          Store.remove(entry.id);
          renderProgress();
          toast('Deleted');
        }
      });
      element.appendChild(item);
    });
  }

  /* ---------------- Render helpers ---------------- */
  function setRing(ringSelector, numberSelector, percentage, blank) {
    $(ringSelector).style.setProperty('--pct', percentage);
    $(numberSelector).textContent = blank ? '—' : percentage;
  }

  function bar(label, value) {
    const row = document.createElement('div');
    row.className = 'bd-row';
    row.innerHTML = `<div class="bd-head"><span>${label}</span><span class="bd-val">${value}</span></div>
      <div class="bd-bar"><div class="bd-fill" style="width:${value}%"></div></div>`;
    return row;
  }

  function tipLi(tip) {
    const item = document.createElement('li');
    item.innerHTML = `<span class="tip-ico">${tip.ico}</span><span>${tip.text}</span>`;
    return item;
  }

  function fmtDate(timestamp) {
    return new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function cap(value) { return value ? value[0].toUpperCase() + value.slice(1) : ''; }

  /* ============================================================
     EVENT WIRING
     ============================================================ */
  function init() {
    $$('.nav-btn').forEach((button) => button.addEventListener('click', () => showView(button.dataset.nav)));
    $('#btn-new-checkin').addEventListener('click', () => showView('capture'));
    $('#btn-install').addEventListener('click', installApp);
    $('#btn-enable-reminders').addEventListener('click', toggleReminders);

    $('#btn-live-camera').addEventListener('click', startCamera);
    $('#btn-capture-frame').addEventListener('click', captureCameraFrame);
    $('#btn-stop-camera').addEventListener('click', stopCamera);
    $('#input-camera').addEventListener('change', (event) => {
      handleFile(event.target.files[0]);
      event.target.value = '';
    });
    $('#input-gallery').addEventListener('change', (event) => {
      handleFile(event.target.files[0]);
      event.target.value = '';
    });

    $('#toggle-ghost').addEventListener('change', (event) => {
      draft.ghostEnabled = event.target.checked;
      updateGhostVisibility();
    });
    $('#ghost-opacity').addEventListener('input', (event) => {
      $('#photo-ghost').style.opacity = String(Number(event.target.value) / 100);
    });

    $$('#region-chips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $$('#region-chips .chip').forEach((item) => item.classList.remove('active'));
        chip.classList.add('active');
        draft.region = chip.dataset.region;
        updateAlignment(draft.region);
      });
    });

    $('#btn-analyze').addEventListener('click', runAnalysis);
    $('#btn-save-entry').addEventListener('click', saveEntry);
    $('#btn-discard').addEventListener('click', () => { toast('Discarded'); showView('home'); });

    $('#btn-info').addEventListener('click', () => $('#modal').classList.remove('hidden'));
    $('#btn-modal-close').addEventListener('click', () => $('#modal').classList.add('hidden'));
    $('#modal').addEventListener('click', (event) => {
      if (event.target.id === 'modal') $('#modal').classList.add('hidden');
    });

    // report & sharing
    $('#btn-share-report').addEventListener('click', shareReport);
    $('#btn-print-report').addEventListener('click', printReport);

    // settings sheet
    $('#btn-settings').addEventListener('click', openSettings);
    $('#btn-settings-close').addEventListener('click', () => $('#settings-sheet').classList.add('hidden'));
    $('#settings-sheet').addEventListener('click', (event) => {
      if (event.target.id === 'settings-sheet') $('#settings-sheet').classList.add('hidden');
    });
    $('#btn-backup').addEventListener('click', backupData);
    $('#input-restore').addEventListener('change', (event) => {
      restoreData(event.target.files[0]);
      event.target.value = '';
    });
    $('#btn-sync-now').addEventListener('click', syncNow);
    $('#btn-sync-disconnect').addEventListener('click', disconnectSync);
    $('#btn-clear-data').addEventListener('click', clearAllData);

    navigator.serviceWorker?.addEventListener('message', (event) => {
      if (event.data?.type === 'OPEN_CAPTURE') showView('capture');
    });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) checkReminderDue();
    });
    window.addEventListener('pagehide', stopCamera);

    if (!localStorage.getItem('keshtrack.seen')) {
      $('#modal').classList.remove('hidden');
      localStorage.setItem('keshtrack.seen', '1');
    }

    registerServiceWorker();
    reminderTimer = setInterval(checkReminderDue, 60 * 60 * 1000);
    const requestedView = new URLSearchParams(location.search).get('view');
    showView(requestedView === 'capture' ? 'capture' : 'home');
  }

  /* ============================================================
     ANDROID NATIVE HOOKS
     ============================================================ */
  window.KeshTrackNative = {
    openCapture() { showView('capture'); return true; },
    handleBack() {
      if (!$('#settings-sheet').classList.contains('hidden')) {
        $('#btn-settings-close').click();
        return true;
      }
      if (!$('#modal').classList.contains('hidden')) {
        $('#btn-modal-close').click();
        return true;
      }
      const active = document.querySelector('.view.active');
      if (active && active.id !== 'view-home') {
        showView('home');
        return true;
      }
      return false;
    },
  };

  document.addEventListener('DOMContentLoaded', init);
})();
