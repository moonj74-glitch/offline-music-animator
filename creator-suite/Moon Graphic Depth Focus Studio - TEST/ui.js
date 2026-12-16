(function () {
  'use strict';
  const $ = id => document.getElementById(id), S = ParallaxStudio, Fc = DepthFocusStudio, dec = new TextDecoder('utf-8', { fatal: true });
  const fields = ['beforeEdge', 'afterEdge', 'add', 'validate', 'planImport'];
  let src = null, result = null, existing = null, epoch = 0, editEpoch = 0, layerRows = [], keyRows = [];
  const status = s => { $('status').textContent = s; };
  function clear() {
    result = existing = null; $('download').disabled = $('downloadReport').disabled = $('frame').disabled = true;
    $('original').removeAttribute('src'); $('candidate').removeAttribute('src'); $('report').textContent = ''; $('radii').textContent = ''; $('frameLabel').textContent = '—';
  }
  function dirty() { editEpoch++; clear(); if (src) status('Focus changed; validate every frame again before export.'); }
  function resetAll() {
    src = null; dirty(); $('identity').textContent = ''; $('layers').replaceChildren(); $('keys').replaceChildren(); layerRows = []; keyRows = [];
    for (const n of fields) $(n).disabled = true; $('verify').disabled = !($('recipe').files[0] && $('camera').files[0]);
    $('sourceStatus').textContent = 'Choose the recipe and its unapproved camera plan.'; status('Verify the recipe and camera plan first.');
  }
  $('recipe').onchange = $('camera').onchange = () => { epoch++; resetAll(); };
  for (const n of ['beforeEdge', 'afterEdge']) $(n).oninput = dirty;
  function buildLayers() {
    $('layers').replaceChildren(); layerRows = [];
    for (const l of src.v.project.scene.layers) {
      const tr = document.createElement('tr'), cb = document.createElement('input'), d = document.createElement('input');
      cb.type = 'checkbox'; cb.disabled = !l.visible; cb.setAttribute('aria-label', 'Focus ' + l.id); cb.oninput = dirty;
      d.type = 'number'; d.step = 'any'; d.min = 0; d.max = 1; d.disabled = !l.visible; d.setAttribute('aria-label', 'Depth ' + l.id); d.oninput = dirty;
      for (const c of [cb, l.id, l.motif.type + (l.visible ? '' : ' (hidden)'), d]) { const td = document.createElement('td'); td.append(c); tr.append(td); }
      $('layers').append(tr); layerRows.push({ id: l.id, cb, d });
    }
  }
  const KEYF = ['frame', 'focus', 'band', 'nearBlur', 'farBlur', 'ease'];
  function buildKeys(keys) {
    $('keys').replaceChildren(); keyRows = [];
    for (const k of keys) {
      const tr = document.createElement('tr'), row = {};
      for (const name of KEYF) {
        const td = document.createElement('td'); let el;
        if (name === 'ease') { el = document.createElement('select'); for (const [v, t] of [['linear', 'Linear'], ['smoothstep', 'Smooth'], ['hold', 'Hold']]) { const o = document.createElement('option'); o.value = v; o.textContent = t; el.append(o); } }
        else { el = document.createElement('input'); el.type = 'number'; el.step = name === 'frame' ? '1' : 'any'; }
        el.setAttribute('aria-label', name + ' key ' + (keyRows.length + 1)); el.value = k[name]; el.oninput = dirty; row[name] = el; td.append(el); tr.append(td);
      }
      const td = document.createElement('td'), b = document.createElement('button'); b.type = 'button'; b.textContent = 'Remove';
      b.onclick = () => { const ks = readKeys(); ks.splice(keyRows.indexOf(row), 1); buildKeys(ks); dirty(); }; td.append(b); tr.append(td);
      $('keys').append(tr); keyRows.push(row);
    }
  }
  const num = el => el.value.trim() === '' ? null : el.valueAsNumber;
  const readKeys = () => keyRows.map(r => ({ frame: num(r.frame), focus: num(r.focus), band: num(r.band), nearBlur: num(r.nearBlur), farBlur: num(r.farBlur), ease: r.ease.value }));
  function readPlan() {
    const p = Fc.draft(src.v, src.camSha);
    p.layers = layerRows.filter(r => r.cb.checked).map(r => ({ id: r.id, depth: num(r.d) }));
    p.before = $('beforeEdge').value; p.after = $('afterEdge').value; p.keys = readKeys(); return p;
  }
  function setPlan(q) {
    const sel = new Map(q.layers.map(l => [l.id, l.depth]));
    for (const r of layerRows) { r.cb.checked = sel.has(r.id); r.d.value = sel.has(r.id) ? String(sel.get(r.id)) : ''; }
    $('beforeEdge').value = q.before; $('afterEdge').value = q.after; buildKeys(q.keys);
  }
  $('add').onclick = () => {
    if (!src) return; const ks = readKeys(), used = new Set(ks.map(k => k.frame)), T = src.v.motion.totalFrames; let f = 0;
    while (used.has(f) && f < T) f++;
    if (f >= T || ks.length >= 64) { status('No unused frame, or 64 keys reached.'); return; }
    ks.push({ frame: f, focus: 0.5, band: 0.1, nearBlur: 0, farBlur: 0, ease: 'hold' }); ks.sort((a, b) => a.frame - b.frame); buildKeys(ks); dirty();
  };
  $('verify').onclick = async () => {
    const n = ++epoch; resetAll(); $('verify').disabled = true; $('sourceStatus').textContent = 'Verifying exact bytes…';
    try {
      const rf = $('recipe').files[0], cf = $('camera').files[0];
      for (const f of [rf, cf]) if (!f || f.size < 1 || f.size > 1000000) throw Error('Choose bounded JSON files');
      const v = await S.verifySource(new Uint8Array(await rf.arrayBuffer())), cb = new Uint8Array(await cf.arrayBuffer());
      const cam = S.compile(v, JSON.parse(dec.decode(cb))), camSha = await S.sha(cb); if (n !== epoch) return;
      src = { v, cam, camSha }; buildLayers(); setPlan(Fc.draft(v, camSha)); $('frame').max = v.motion.totalFrames - 1; for (const k of fields) $(k).disabled = false;
      $('sourceStatus').textContent = 'Verified source ' + v.sourceSha256.slice(0, 12) + '… and its camera plan ' + camSha.slice(0, 12) + '… (every frame passes the camera checks)';
      $('identity').textContent = JSON.stringify({ sourceSha256: v.sourceSha256, revisionSha256: v.revisionSha256, cameraPlanSha256: camSha, stage: [v.project.scene.width, v.project.scene.height],
        frames: v.motion.totalFrames, fps: v.motion.fps, visible: v.visibleIds, hidden: v.hiddenIds, cameraLayers: cam.plan.layers }, null, 2);
      status('Tick focus layers, type their depths, add focus keys, then validate.');
    } catch (e) { if (n === epoch) $('sourceStatus').textContent = 'Rejected: ' + e.message; }
    finally { if (n === epoch) $('verify').disabled = !($('recipe').files[0] && $('camera').files[0]); }
  };
  $('planImport').onchange = async () => {
    const s = src, n = ++editEpoch; clear();
    try {
      const f = $('planImport').files[0]; if (!s || !f || f.size < 1 || f.size > 1000000) throw Error('Choose a bounded focus plan JSON');
      const q = JSON.parse(dec.decode(new Uint8Array(await f.arrayBuffer()))); if (n !== editEpoch || s !== src) return;
      setPlan(Fc.compile(s.v, s.cam, s.camSha, q).plan); status('Focus plan reopened: it matches this exact recipe and camera plan and passes every frame. Validate to preview before export.');
    } catch (e) { if (n === editEpoch && s === src) status('Focus plan rejected; nothing exported: ' + e.message); }
    finally { $('planImport').value = ''; }
  };
  function preview(f) {
    const a = existing.renderFrame(f), b = Fc.renderComposite(src.v, result.prepared, f), row = result.report.perFrame[f];
    $('original').src = 'data:image/png;base64,' + a.data; $('candidate').src = 'data:image/png;base64,' + b.data; $('frameLabel').textContent = f + ' / ' + (src.v.motion.totalFrames - 1);
    $('radii').textContent = !row.focusEnabled ? 'Focus off at this frame (identical to camera only)' : 'Focus ' + row.focus.toFixed(3) + ' · band ' + row.band.toFixed(3) + ' · ' +
      row.layers.map(l => l.id + ' ' + l.rawRadius.toFixed(2) + '→' + l.effectiveRadius + ' px').join(' · ');
  }
  $('validate').onclick = () => {
    clear();
    try {
      const r = Fc.compile(src.v, src.cam, src.camSha, readPlan());
      result = r; existing = ParallaxBridge.candidate(src.v.project, src.v.motion, 'composite', src.cam.prepared); $('frame').value = '0'; preview(0);
      const shown = { ...r.report }; delete shown.perFrame; $('report').textContent = JSON.stringify(shown, null, 2);
      $('frame').disabled = $('download').disabled = $('downloadReport').disabled = false;
      status('All ' + r.report.framesValidated + ' frames validated (' + r.report.blurOps + ' layer blurs). Review, then export this exact focus plan.');
    } catch (e) { clear(); status('Focus rejected; no export: ' + e.message); }
  };
  $('frame').oninput = () => { if (result) try { preview(Number($('frame').value)); } catch (e) { clear(); status('Preview failed: ' + e.message); } };
  const save = (obj, name) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([S.bytes(obj)], { type: 'application/json' })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  $('download').onclick = () => { if (result) save(result.plan, 'Depth Focus Plan TEST.json'); };
  $('downloadReport').onclick = () => { if (result) save(result.report, 'Depth Focus Report TEST.json'); };
  resetAll();
})();
