/* ============================================================
   report.js — shareable progress report & data export

   - Shareable summary image (Web Share API on Android; download
     fallback elsewhere)
   - Printable HTML report (save as PDF from the browser)
   - JSON backup download & restore (local, offline)
   ============================================================ */

const Report = (() => {

  function buildSummary() {
    const asc = Store.all();
    if (!asc.length) return null;
    const latest = asc[asc.length - 1];
    const first = asc[0];
    const scores = asc.map((e) => e.hairScore);
    const best = Math.max(...scores);
    const delta = latest.hairScore - first.hairScore;
    return {
      count: asc.length,
      latest: latest.hairScore,
      first: first.hairScore,
      best,
      delta,
      deltaText: asc.length < 2 ? 'First check-in'
        : (delta > 0 ? `Up ${delta} points` : delta < 0 ? `Down ${Math.abs(delta)} points` : 'Holding steady'),
      band: latest.band.label,
      stage: latest.stage.stage,
      region: latest.region,
      fromDate: fmt(first.ts),
      toDate: fmt(latest.ts),
      scores,
      entries: asc,
    };
  }

  function fmt(ts) {
    return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /* ---------------- Shareable image ---------------- */
  function generateSummaryImageBlob() {
    const s = buildSummary();
    const W = 1080, H = 1350;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0f766e');
    grad.addColorStop(1, '#0b5c56');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#e6fffb';
    ctx.font = '700 60px system-ui, sans-serif';
    ctx.fillText('KeshTrack', W / 2, 130);
    ctx.font = '400 34px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(230,255,251,0.75)';
    ctx.fillText('My hair health progress', W / 2, 185);

    // score ring
    const cx = W / 2, cy = 470, r = 190;
    ctx.lineWidth = 40;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#5eead4';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (s.latest / 100) * Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 150px system-ui, sans-serif';
    ctx.fillText(String(s.latest), cx, cy + 45);
    ctx.font = '500 36px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText(s.band, cx, cy + 130);

    // sparkline
    drawSparkline(ctx, s.scores, 120, 720, W - 240, 220);

    // stats row
    ctx.textAlign = 'center';
    stat(ctx, W * 0.25, 1050, s.count, 'Check-ins');
    stat(ctx, W * 0.5, 1050, (s.delta > 0 ? '+' : '') + s.delta, 'Change');
    stat(ctx, W * 0.75, 1050, 'S' + s.stage, 'Est. stage');

    ctx.fillStyle = 'rgba(230,255,251,0.7)';
    ctx.font = '400 30px system-ui, sans-serif';
    ctx.fillText(`${s.fromDate}  —  ${s.toDate}`, W / 2, 1200);
    ctx.font = '400 24px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(230,255,251,0.5)';
    ctx.fillText('Self-tracking estimate — not medical advice', W / 2, 1280);

    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  }

  function drawSparkline(ctx, scores, x, y, w, h) {
    if (scores.length < 2) return;
    const min = 0, max = 100;
    const pts = scores.map((v, i) => ({
      px: x + (i / (scores.length - 1)) * w,
      py: y + h - ((v - min) / (max - min)) * h,
    }));
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 6;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.px, p.py) : ctx.moveTo(p.px, p.py)));
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    pts.forEach((p) => { ctx.beginPath(); ctx.arc(p.px, p.py, 8, 0, Math.PI * 2); ctx.fill(); });
  }

  function stat(ctx, x, y, value, label) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 70px system-ui, sans-serif';
    ctx.fillText(String(value), x, y);
    ctx.fillStyle = 'rgba(230,255,251,0.7)';
    ctx.font = '400 28px system-ui, sans-serif';
    ctx.fillText(label, x, y + 44);
  }

  async function share() {
    const s = buildSummary();
    if (!s) throw new Error('No check-ins to share yet.');
    const text = `My KeshTrack hair score is ${s.latest}/100 (${s.band}). ${s.deltaText} across ${s.count} check-ins.`;
    const blob = await generateSummaryImageBlob();
    const file = new File([blob], 'keshtrack-progress.png', { type: 'image/png' });

    if (window.AndroidBridge) {
      const dataUrl = await blobToDataUrl(blob);
      window.AndroidBridge.shareBase64(dataUrl, 'image/png', 'keshtrack-progress.png', text);
      return { ok: true, method: 'android-share' };
    }

    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'My KeshTrack progress', text });
        return { ok: true, method: 'share-image' };
      }
      if (navigator.share) {
        await navigator.share({ title: 'My KeshTrack progress', text });
        downloadBlob(blob, 'keshtrack-progress.png');
        return { ok: true, method: 'share-text' };
      }
    } catch (error) {
      if (error && error.name === 'AbortError') return { ok: false, aborted: true };
      console.warn('Share failed, downloading instead', error);
    }
    downloadBlob(blob, 'keshtrack-progress.png');
    return { ok: true, method: 'download' };
  }

  /* ---------------- Printable report (save as PDF) ---------------- */
  function openPrintable() {
    const s = buildSummary();
    if (!s) throw new Error('No check-ins yet.');
    const rows = s.entries.slice().reverse().map((e) => `
      <tr>
        <td>${fmt(e.ts)}</td>
        <td>${cap(e.region)}</td>
        <td><strong>${e.hairScore}</strong></td>
        <td>${e.band.label}</td>
        <td>${e.stage.stage}/6</td>
        <td>${(e.analysisEngine === 'mediapipe') ? 'ML' : 'Est.'}</td>
      </tr>`).join('');
    const tips = (s.entries[s.entries.length - 1].tips || [])
      .map((t) => `<li>${escapeHtml(t.text)}</li>`).join('');

    const html = `<!doctype html><html><head><meta charset="utf-8">
      <title>KeshTrack Progress Report</title>
      <style>
        body{font-family:system-ui,Segoe UI,Roboto,sans-serif;color:#0f1a1a;margin:32px;line-height:1.5}
        h1{color:#0f766e;margin:0 0 4px}
        .sub{color:#4b5a5a;margin:0 0 24px}
        .cards{display:flex;gap:12px;margin:0 0 24px;flex-wrap:wrap}
        .c{border:1px solid #e3e9e9;border-radius:12px;padding:14px 18px;min-width:120px}
        .c b{display:block;font-size:28px;color:#0f766e}
        .c span{font-size:12px;color:#8a9a9a;text-transform:uppercase;letter-spacing:.5px}
        table{width:100%;border-collapse:collapse;margin-top:8px;font-size:14px}
        th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #eee}
        th{color:#4b5a5a;font-size:12px;text-transform:uppercase;letter-spacing:.5px}
        ul{padding-left:18px}
        .disclaimer{margin-top:28px;font-size:12px;color:#8a9a9a;border-top:1px solid #eee;padding-top:14px}
        @media print{.noprint{display:none}}
      </style></head><body>
      <h1>KeshTrack Progress Report</h1>
      <p class="sub">${s.fromDate} — ${s.toDate}</p>
      <div class="cards">
        <div class="c"><b>${s.latest}</b><span>Latest score</span></div>
        <div class="c"><b>${(s.delta > 0 ? '+' : '') + s.delta}</b><span>Change</span></div>
        <div class="c"><b>${s.count}</b><span>Check-ins</span></div>
        <div class="c"><b>${s.stage}/6</b><span>Est. stage</span></div>
      </div>
      <h3>Check-in history</h3>
      <table><thead><tr><th>Date</th><th>Area</th><th>Score</th><th>Band</th><th>Stage</th><th>Engine</th></tr></thead>
      <tbody>${rows}</tbody></table>
      ${tips ? `<h3>Latest guidance</h3><ul>${tips}</ul>` : ''}
      <p class="disclaimer">Generated by KeshTrack. Scores are automated self-tracking estimates, not a medical diagnosis. Consult a qualified dermatologist for diagnosis or treatment.</p>
      <button class="noprint" onclick="window.print()" style="margin-top:20px;padding:12px 18px;border:0;border-radius:10px;background:#0f766e;color:#fff;font-weight:700;cursor:pointer">Save as PDF / Print</button>
      </body></html>`;

    if (window.AndroidBridge) {
      window.AndroidBridge.printHtml(html);
      return { ok: true, method: 'android-print' };
    }

    const win = window.open('', '_blank');
    if (!win) throw new Error('Please allow pop-ups to open the report.');
    win.document.open();
    win.document.write(html);
    win.document.close();
    return { ok: true };
  }

  /* ---------------- JSON backup / restore ---------------- */
  function downloadBackup() {
    const payload = Store.exportData();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, `keshtrack-backup-${stamp}.json`);
    return { ok: true, count: payload.entries.length };
  }

  function restoreFromFile(file, mode = 'merge') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const payload = JSON.parse(reader.result);
          resolve(Store.importData(payload, mode));
        } catch (error) {
          reject(new Error('Could not read that backup file. ' + (error.message || '')));
        }
      };
      reader.onerror = () => reject(new Error('Could not read that file.'));
      reader.readAsText(file);
    });
  }

  function downloadBlob(blob, filename) {
    if (window.AndroidBridge) {
      blobToDataUrl(blob).then((dataUrl) => {
        window.AndroidBridge.downloadBase64(dataUrl, blob.type || 'application/octet-stream', filename);
      });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not prepare the file.'));
      reader.readAsDataURL(blob);
    });
  }

  function cap(v) { return v ? v[0].toUpperCase() + v.slice(1) : ''; }
  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  return { buildSummary, generateSummaryImageBlob, share, openPrintable, downloadBackup, restoreFromFile };
})();
