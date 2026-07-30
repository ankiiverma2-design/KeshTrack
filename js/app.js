/* ============================================================
   app.js — KeshTrack UI controller
   Ties together storage.js + analysis.js and drives the views.
   ============================================================ */

(() => {
  'use strict';

  // ---- transient state for the in-progress check-in ----
  const draft = {
    thumb: null,
    imageData: null,
    region: 'hairline',
    answers: {},
    result: null,
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  /* ---------------- View routing ---------------- */
  function showView(name) {
    $$('.view').forEach((v) => v.classList.remove('active'));
    const view = $('#view-' + name);
    if (view) view.classList.add('active');
    $$('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.nav === name));
    window.scrollTo(0, 0);
    if (name === 'home') renderHome();
    if (name === 'progress') renderProgress();
    if (name === 'capture') resetCapture();
  }

  /* ---------------- Toast ---------------- */
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  /* ============================================================
     HOME
     ============================================================ */
  function renderHome() {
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

    // trend vs previous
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
    latest.tips.slice(0, 3).forEach((t) => tips.appendChild(tipLi(t)));
  }

  /* ============================================================
     CAPTURE
     ============================================================ */
  function resetCapture() {
    draft.thumb = null;
    draft.imageData = null;
    draft.region = 'hairline';
    draft.answers = {};
    draft.result = null;

    $('#photo-preview').innerHTML =
      '<div class="photo-placeholder"><span>🧑‍🦱</span><p>No photo yet</p></div>';
    $$('#region-chips .chip').forEach((c, i) => c.classList.toggle('active', i === 0));
    renderQuiz();
    updateAnalyzeState();
  }

  function renderQuiz() {
    const c = $('#quiz-container');
    c.innerHTML = '';
    Analysis.QUESTIONS.forEach((q) => {
      const wrap = document.createElement('div');
      wrap.className = 'quiz-q';
      const qt = document.createElement('div');
      qt.className = 'q-text';
      qt.textContent = q.text;
      wrap.appendChild(qt);

      const grp = document.createElement('div');
      grp.className = 'opt-group';
      q.options.forEach((o) => {
        const b = document.createElement('button');
        b.className = 'opt';
        b.textContent = o.label;
        b.addEventListener('click', () => {
          draft.answers[q.id] = o.v;
          grp.querySelectorAll('.opt').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          updateAnalyzeState();
        });
        grp.appendChild(b);
      });
      wrap.appendChild(grp);
      c.appendChild(wrap);
    });
  }

  function updateAnalyzeState() {
    const answered = Object.keys(draft.answers).length;
    const ready = draft.imageData && answered >= Analysis.QUESTIONS.length;
    const btn = $('#btn-analyze');
    btn.disabled = !ready;
    if (!draft.imageData) btn.textContent = 'Add a photo to continue';
    else if (answered < Analysis.QUESTIONS.length)
      btn.textContent = `Answer all questions (${answered}/${Analysis.QUESTIONS.length})`;
    else btn.textContent = 'Analyze my hair';
  }

  async function handleFile(file) {
    if (!file) return;
    try {
      const { thumb, imageData } = await Store.processImage(file);
      draft.thumb = thumb;
      draft.imageData = imageData;
      $('#photo-preview').innerHTML = `<img src="${thumb}" alt="Your photo" />`;
      updateAnalyzeState();
    } catch (e) {
      console.error(e);
      toast('Could not read that image');
    }
  }

  function runAnalysis() {
    if (!draft.imageData) return;
    const overlay = document.createElement('div');
    overlay.className = 'analyzing';
    overlay.innerHTML = '<div><div class="spinner"></div><p>Analyzing your photo…</p></div>';
    document.body.appendChild(overlay);

    // let the overlay paint before the (synchronous) crunch
    setTimeout(() => {
      const metrics = Analysis.analyzeImage(draft.imageData);
      draft.result = Analysis.score(metrics, draft.answers, draft.region);
      overlay.remove();
      renderResult();
      showView('result');
    }, 650);
  }

  /* ============================================================
     RESULT
     ============================================================ */
  function renderResult() {
    const r = draft.result;
    setRing('#result-score-ring', '#result-score', r.hairScore);

    const badge = $('#result-band');
    badge.textContent = r.band.label;
    badge.style.background = r.band.color;
    $('#result-stage').textContent = r.stage.text;

    // breakdown bars
    const bd = $('#result-breakdown');
    bd.innerHTML = '';
    const rows = [
      ['Hair density (photo)', r.metrics.density],
      ['Coverage', r.metrics.coverage],
      ['Texture / fullness', r.metrics.texture],
      ['Evenness', r.metrics.uniformity],
    ];
    rows.forEach(([label, val]) => bd.appendChild(bar(label, val)));

    const tips = $('#result-tips');
    tips.innerHTML = '';
    r.tips.forEach((t) => tips.appendChild(tipLi(t)));
  }

  function saveEntry() {
    const r = draft.result;
    Store.save({
      id: Store.newId(),
      ts: Date.now(),
      thumb: draft.thumb,
      region: draft.region,
      hairScore: r.hairScore,
      band: r.band,
      stage: r.stage,
      metrics: r.metrics,
      tips: r.tips,
      answers: draft.answers,
    });
    toast('Saved to your timeline ✓');
    showView('progress');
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

    drawChart(list.slice().reverse()); // oldest -> newest
    renderCompare(list);
    renderTimeline(list);
  }

  function drawChart(chrono) {
    const el = $('#chart');
    const W = 320, H = 160, pad = 26;
    if (chrono.length === 1) {
      el.innerHTML = `<p style="color:var(--ink-faint);font-size:13px;text-align:center;padding:20px 0">
        One check-in so far. Add another to see your trend line.</p>`;
    }
    const pts = chrono.map((e, i) => {
      const x = pad + (i * (W - pad * 2)) / Math.max(1, chrono.length - 1);
      const y = H - pad - (e.hairScore / 100) * (H - pad * 2);
      return { x, y, e };
    });
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join(' ');
    const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${H - pad} L ${pts[0].x.toFixed(1)} ${H - pad} Z`;
    const dots = pts.map((p) =>
      `<circle class="chart-dot" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" />
       <text class="chart-lbl" x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle">${p.e.hairScore}</text>`
    ).join('');

    const svg = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Hair score trend">
        <defs><linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#14b8a6"/><stop offset="100%" stop-color="#14b8a6" stop-opacity="0"/>
        </linearGradient></defs>
        <line class="chart-axis" x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" />
        <text class="chart-lbl" x="2" y="${pad + 4}">100</text>
        <text class="chart-lbl" x="6" y="${H - pad}">0</text>
        ${chrono.length > 1 ? `<path class="chart-area" d="${area}" />
        <path class="chart-line" d="${line}" />` : ''}
        ${dots}
      </svg>`;
    el.innerHTML = (chrono.length === 1 ? el.innerHTML : '') + svg;
  }

  function renderCompare(listDesc) {
    const el = $('#compare');
    const latest = listDesc[0];
    const first = listDesc[listDesc.length - 1];
    if (listDesc.length < 2) {
      el.innerHTML = `<p style="grid-column:1/-1;color:var(--ink-faint);font-size:13px;text-align:center;padding:8px 0">
        Save at least two check-ins to compare before &amp; after.</p>`;
      return;
    }
    el.innerHTML = `
      ${cmpFig(first, 'First', 'then')}
      ${cmpFig(latest, 'Latest', 'now')}`;
  }

  function cmpFig(e, tag, when) {
    const img = e.thumb
      ? `<img src="${e.thumb}" alt="${tag}" />`
      : `<div class="tl-thumb" style="width:100%;aspect-ratio:1/1;border-radius:var(--radius-sm)"></div>`;
    return `<figure>${img}
      <figcaption>${tag} · <span class="cmp-score">${e.hairScore}</span><br>${fmtDate(e.ts)}</figcaption>
    </figure>`;
  }

  function renderTimeline(listDesc) {
    const el = $('#timeline');
    el.innerHTML = '';
    listDesc.forEach((e) => {
      const item = document.createElement('div');
      item.className = 'tl-item';
      item.innerHTML = `
        ${e.thumb ? `<img class="tl-thumb" src="${e.thumb}" alt="" />` : '<div class="tl-thumb"></div>'}
        <div class="tl-body">
          <div class="tl-date">${fmtDate(e.ts)}</div>
          <div class="tl-meta">${cap(e.region)} · ${e.band.label} · Stage ${e.stage.stage}/6</div>
        </div>
        <div class="tl-score">${e.hairScore}</div>
        <button class="tl-del" data-id="${e.id}" aria-label="Delete">✕</button>`;
      item.querySelector('.tl-del').addEventListener('click', () => {
        if (confirm('Delete this check-in?')) {
          Store.remove(e.id);
          renderProgress();
          toast('Deleted');
        }
      });
      el.appendChild(item);
    });
  }

  /* ============================================================
     Small render helpers
     ============================================================ */
  function setRing(ringSel, numSel, pct, blank) {
    const ring = $(ringSel);
    ring.style.setProperty('--pct', pct);
    $(numSel).textContent = blank ? '—' : pct;
  }

  function bar(label, val) {
    const row = document.createElement('div');
    row.className = 'bd-row';
    row.innerHTML = `
      <div class="bd-head"><span>${label}</span><span class="bd-val">${val}</span></div>
      <div class="bd-bar"><div class="bd-fill" style="width:${val}%"></div></div>`;
    return row;
  }

  function tipLi(t) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="tip-ico">${t.ico}</span><span>${t.text}</span>`;
    return li;
  }

  function fmtDate(ts) {
    return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : ''; }

  /* ============================================================
     Wire up events
     ============================================================ */
  function init() {
    // nav
    $$('.nav-btn').forEach((b) => b.addEventListener('click', () => showView(b.dataset.nav)));
    $('#btn-new-checkin').addEventListener('click', () => showView('capture'));

    // photo inputs
    $('#input-camera').addEventListener('change', (e) => handleFile(e.target.files[0]));
    $('#input-gallery').addEventListener('change', (e) => handleFile(e.target.files[0]));

    // region chips
    $$('#region-chips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        $$('#region-chips .chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        draft.region = chip.dataset.region;
      });
    });

    // analyze / save / discard
    $('#btn-analyze').addEventListener('click', runAnalysis);
    $('#btn-save-entry').addEventListener('click', saveEntry);
    $('#btn-discard').addEventListener('click', () => { toast('Discarded'); showView('home'); });

    // modal
    $('#btn-info').addEventListener('click', () => $('#modal').classList.remove('hidden'));
    $('#btn-modal-close').addEventListener('click', () => $('#modal').classList.add('hidden'));
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') $('#modal').classList.add('hidden'); });

    // first-run disclaimer
    if (!localStorage.getItem('keshtrack.seen')) {
      $('#modal').classList.remove('hidden');
      localStorage.setItem('keshtrack.seen', '1');
    }

    showView('home');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
