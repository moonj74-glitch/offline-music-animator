(function () {
  'use strict';
  const $ = id => document.getElementById(id), S = ParallaxStudio, Fc = DepthFocusStudio, W = WrittenFocus, dec = new TextDecoder('utf-8', { fatal: true });
  let src = null, result = null, existing = null, epoch = 0, editEpoch = 0;
  const status = s => { $('status').textContent = s; };
  function clear() {
    result = existing = null; $('download').disabled = $('downloadReport').disabled = $('frame').disabled = true; $('parsed').textContent = '';
    $('original').removeAttribute('src'); $('candidate').removeAttribute('src'); $('report').textContent = ''; $('radii').textContent = ''; $('frameLabel').textContent = '—';
  }
  function dirty() { editEpoch++; clear(); if (src) status('Directions changed; read and validate again before export.'); }
  function resetAll() {
    src = null; dirty(); $('identity').textContent = ''; $('directions').disabled = $('validate').disabled = $('planImport').disabled = true;
    $('verify').disabled = !($('recipe').files[0] && $('camera').files[0]); $('sourceStatus').textContent = 'Choose the recipe and its unapproved camera plan.'; status('Verify the recipe and camera plan first.');
  }
  $('recipe').onchange = $('camera').onchange = () => { epoch++; resetAll(); };
  $('directions').oninput = dirty;
  $('verify').onclick = async () => {
    const n = ++epoch; resetAll(); $('verify').disabled = true; $('sourceStatus').textContent = 'Verifying exact bytes…';
    try {
      const rf = $('recipe').files[0], cf = $('camera').files[0];
      for (const f of [rf, cf]) if (!f || f.size < 1 || f.size > 1000000) throw Error('Choose bounded JSON files');
      const v = await S.verifySource(new Uint8Array(await rf.arrayBuffer())), cb = new Uint8Array(await cf.arrayBuffer());
      const cam = S.compile(v, JSON.parse(dec.decode(cb))), camSha = await S.sha(cb); if (n !== epoch) return;
      src = { v, cam, camSha }; $('frame').max = v.motion.totalFrames - 1; $('directions').disabled = $('validate').disabled = $('planImport').disabled = false;
      $('sourceStatus').textContent = 'Verified source ' + v.sourceSha256.slice(0, 12) + '… and camera plan ' + camSha.slice(0, 12) + '… · ' + v.motion.totalFrames + ' frames at ' + v.motion.fps + ' fps · visible layers: ' + v.visibleIds.join(', ');
      $('identity').textContent = JSON.stringify({ sourceSha256: v.sourceSha256, revisionSha256: v.revisionSha256, cameraPlanSha256: camSha, directionsContext: W.context(v), hiddenIds: v.hiddenIds }, null, 2);
      status('Write the focus directions, then read and validate them.');
    } catch (e) { if (n === epoch) $('sourceStatus').textContent = 'Rejected: ' + e.message; }
    finally { if (n === epoch) $('verify').disabled = !($('recipe').files[0] && $('camera').files[0]); }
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
      const r = W.compile(src.v, src.cam, src.camSha, $('directions').value);
      result = r; existing = ParallaxBridge.candidate(src.v.project, src.v.motion, 'composite', src.cam.prepared); $('frame').value = '0'; preview(0);
      $('parsed').textContent = JSON.stringify(r.plan, null, 2); const shown = { ...r.report }; delete shown.perFrame; $('report').textContent = JSON.stringify(shown, null, 2);
      $('frame').disabled = $('download').disabled = $('downloadReport').disabled = false;
      status('Directions read; all ' + r.report.framesValidated + ' frames validated (' + r.report.blurOps + ' layer blurs). Review, then export this exact focus plan.');
    } catch (e) { clear(); status('Directions rejected; no export: ' + e.message); }
  };
  $('planImport').onchange = async () => {
    const s = src, n = ++editEpoch; clear();
    try {
      const f = $('planImport').files[0]; if (!s || !f || f.size < 1 || f.size > 1000000) throw Error('Choose a bounded focus plan JSON');
      const q = JSON.parse(dec.decode(new Uint8Array(await f.arrayBuffer()))); if (n !== editEpoch || s !== src) return;
      $('directions').value = W.reopen(s.v, s.cam, s.camSha, q).text;
      status('Focus plan reopened as written directions (matches this exact recipe and camera plan; every frame passes). Read and validate to preview before export.');
    } catch (e) { if (n === editEpoch && s === src) status('Focus plan not reopened; nothing exported: ' + e.message); }
    finally { $('planImport').value = ''; }
  };
  $('frame').oninput = () => { if (result) try { preview(Number($('frame').value)); } catch (e) { clear(); status('Preview failed: ' + e.message); } };
  const save = (obj, name) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([S.bytes(obj)], { type: 'application/json' })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  $('download').onclick = () => { if (result) save(result.plan, 'Written Focus Plan TEST.json'); };
  $('downloadReport').onclick = () => { if (result) save(result.report, 'Written Focus Report TEST.json'); };
  resetAll();
})();
