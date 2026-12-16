(function () {
  'use strict';
  const $ = id => document.getElementById(id), S = ParallaxStudio, dec = new TextDecoder('utf-8', { fatal: true });
  const fields = ['px', 'py', 'beforeEdge', 'afterEdge', 'add', 'planImport', 'validate'];
  let verified = null, result = null, engines = null, epoch = 0, editEpoch = 0, layerRows = [], keyRows = [];
  const status = s => { $('status').textContent = s; };
  function clear() {
    result = engines = null; $('download').disabled = $('downloadReport').disabled = $('frame').disabled = true;
    $('original').removeAttribute('src'); $('candidate').removeAttribute('src'); $('report').textContent = ''; $('cam').textContent = ''; $('frameLabel').textContent = '—';
  }
  function dirty() { editEpoch++; clear(); if (verified) status('Plan changed; validate every frame again before export.'); }
  function resetAll() {
    verified = null; dirty(); $('identity').textContent = ''; $('layers').replaceChildren(); $('keys').replaceChildren(); layerRows = []; keyRows = [];
    for (const n of fields) $(n).disabled = true; $('verify').disabled = !$('recipe').files[0];
    $('sourceStatus').textContent = 'Choose one explicit extension motion recipe.'; status('Verify a source recipe first.');
  }
  $('recipe').onchange = () => { epoch++; resetAll(); };
  for (const n of ['px', 'py', 'beforeEdge', 'afterEdge']) $(n).oninput = dirty;

  function buildLayers() {
    $('layers').replaceChildren(); layerRows = [];
    for (const l of verified.project.scene.layers) {
      const tr = document.createElement('tr'), cb = document.createElement('input'), d = document.createElement('input');
      cb.type = 'checkbox'; cb.dataset.layer = l.id; cb.disabled = !l.visible; cb.setAttribute('aria-label', 'Move ' + l.id); cb.oninput = dirty;
      d.type = 'number'; d.step = 'any'; d.min = 0; d.max = 1; d.dataset.depth = l.id; d.disabled = !l.visible; d.setAttribute('aria-label', 'Depth ' + l.id); d.oninput = dirty;
      for (const c of [cb, l.id, l.motif.type, l.visible ? 'yes' : 'hidden', d]) { const td = document.createElement('td'); td.append(c); tr.append(td); }
      $('layers').append(tr); layerRows.push({ id: l.id, cb, d });
    }
  }
  function buildKeys(keys) {
    $('keys').replaceChildren(); keyRows = [];
    for (const k of keys) {
      const tr = document.createElement('tr'), row = {};
      for (const name of ['frame', 'panX', 'panY', 'zoom', 'roll', 'ease']) {
        const td = document.createElement('td'); let el;
        if (name === 'ease') { el = document.createElement('select'); for (const [v, t] of [['linear', 'Linear'], ['smoothstep', 'Smooth'], ['hold', 'Hold']]) { const o = document.createElement('option'); o.value = v; o.textContent = t; el.append(o); } }
        else { el = document.createElement('input'); el.type = 'number'; el.step = name === 'frame' ? '1' : 'any'; }
        el.dataset.field = name; el.setAttribute('aria-label', name + ' key ' + (keyRows.length + 1)); el.value = k[name]; el.oninput = dirty; row[name] = el; td.append(el); tr.append(td);
      }
      const td = document.createElement('td'), b = document.createElement('button'); b.type = 'button'; b.textContent = 'Remove';
      b.onclick = () => { const ks = readKeys(); ks.splice(keyRows.indexOf(row), 1); buildKeys(ks); dirty(); }; td.append(b); tr.append(td);
      $('keys').append(tr); keyRows.push(row);
    }
  }
  const readKeys = () => keyRows.map(r => ({ frame: r.frame.valueAsNumber, panX: r.panX.valueAsNumber, panY: r.panY.valueAsNumber, zoom: r.zoom.valueAsNumber, roll: r.roll.valueAsNumber, ease: r.ease.value }));
  function readPlan() {
    const p = S.draft(verified);
    p.layers = layerRows.filter(r => r.cb.checked).map(r => ({ id: r.id, depth: r.d.value.trim() === '' ? null : r.d.valueAsNumber }));
    p.pivot = { x: $('px').valueAsNumber, y: $('py').valueAsNumber }; p.before = $('beforeEdge').value; p.after = $('afterEdge').value; p.keys = readKeys();
    return p;
  }
  function setPlan(q) {
    const sel = new Map(q.layers.map(l => [l.id, l.depth]));
    for (const r of layerRows) { r.cb.checked = sel.has(r.id); r.d.value = sel.has(r.id) ? String(sel.get(r.id)) : ''; }
    $('px').value = q.pivot.x; $('py').value = q.pivot.y; $('beforeEdge').value = q.before; $('afterEdge').value = q.after; buildKeys(q.keys);
  }
  $('add').onclick = () => {
    if (!verified) return; const ks = readKeys(), used = new Set(ks.map(k => k.frame)); let f = 0;
    while (used.has(f) && f < verified.motion.totalFrames) f++;
    if (f >= verified.motion.totalFrames || ks.length >= 64) { status('No unused frame, or 64 keys reached.'); return; }
    ks.push({ frame: f, panX: 0, panY: 0, zoom: 1, roll: 0, ease: 'hold' }); ks.sort((a, b) => a.frame - b.frame); buildKeys(ks); dirty();
  };
  $('verify').onclick = async () => {
    const n = ++epoch; resetAll(); $('verify').disabled = true; $('sourceStatus').textContent = 'Verifying exact source bytes…';
    try {
      const f = $('recipe').files[0]; if (!f || f.size < 1 || f.size > 1000000) throw Error('Choose one bounded JSON recipe');
      const v = await S.verifySource(new Uint8Array(await f.arrayBuffer())); if (n !== epoch) return;
      verified = v; buildLayers(); setPlan(S.draft(v)); $('frame').max = v.motion.totalFrames - 1; for (const k of fields) $(k).disabled = false;
      $('sourceStatus').textContent = 'Verified source ' + v.sourceSha256.slice(0, 12) + '… with ' + v.project.scene.layers.length + ' layers over ' + v.motion.totalFrames + ' frames';
      $('identity').textContent = JSON.stringify({ sourceSha256: v.sourceSha256, revisionSha256: v.revisionSha256, stage: [v.project.scene.width, v.project.scene.height], motion: v.motion, visible: v.visibleIds, hidden: v.hiddenIds }, null, 2);
      status('Tick layers, type their depths, set the camera keys, then validate.');
    } catch (e) { if (n === epoch) $('sourceStatus').textContent = 'Source rejected: ' + e.message; }
    finally { if (n === epoch) $('verify').disabled = !$('recipe').files[0]; }
  };
  $('planImport').onchange = async () => {
    const v = verified, n = ++editEpoch; clear();
    try {
      const f = $('planImport').files[0]; if (!v || !f || f.size < 1 || f.size > 1000000) throw Error('Choose a bounded plan JSON');
      const q = JSON.parse(dec.decode(new Uint8Array(await f.arrayBuffer()))); if (n !== editEpoch || v !== verified) return;
      const r = S.compile(v, q); setPlan(r.plan); status('Imported plan matches this exact source and passed every frame. Validate to preview before export.');
    } catch (e) { if (n === editEpoch && v === verified) status('Plan rejected; nothing exported: ' + e.message); }
    finally { $('planImport').value = ''; }
  };
  function preview(f) {
    const a = engines.a.renderFrame(f), b = engines.b.renderFrame(f), c = result.report.camera[f];
    $('original').src = 'data:image/png;base64,' + a.data; $('candidate').src = 'data:image/png;base64,' + b.data;
    $('frameLabel').textContent = f + ' / ' + (verified.motion.totalFrames - 1);
    $('cam').textContent = c.neutral ? 'Camera neutral at this frame (identical to source)' : 'Camera pan ' + c.panX.toFixed(2) + ', ' + c.panY.toFixed(2) + ' px · zoom ' + c.zoom.toFixed(3) + ' · roll ' + c.roll.toFixed(2) + '° · ' + c.changedLayers + ' layers moved';
  }
  $('validate').onclick = () => {
    clear();
    try {
      const r = S.compile(verified, readPlan()), a = ParallaxBridge.baseline(verified.project, verified.motion, 'composite'), b = ParallaxBridge.candidate(verified.project, verified.motion, 'composite', r.prepared);
      result = r; engines = { a, b }; $('frame').value = '0'; preview(0);
      const shown = { ...r.report }; delete shown.camera; $('report').textContent = JSON.stringify(shown, null, 2);
      $('frame').disabled = $('download').disabled = $('downloadReport').disabled = false; status('All ' + r.report.framesValidated + ' frames validated. Review, then export this exact plan.');
    } catch (e) { clear(); status('Camera rejected; no export: ' + e.message); }
  };
  $('frame').oninput = () => { if (result) try { preview(Number($('frame').value)); } catch (e) { clear(); status('Preview failed: ' + e.message); } };
  const save = (obj, name) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([S.bytes(obj)], { type: 'application/json' })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  $('download').onclick = () => { if (result) save(result.plan, 'Parallax Camera Plan TEST.json'); };
  $('downloadReport').onclick = () => { if (result) save(result.report, 'Parallax Camera Report TEST.json'); };
  resetAll();
})();
