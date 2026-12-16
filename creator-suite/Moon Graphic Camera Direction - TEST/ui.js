(function () {
  'use strict';
  const $ = id => document.getElementById(id), S = ParallaxStudio, W = WrittenCamera, dec = new TextDecoder('utf-8', { fatal: true });
  let verified = null, result = null, engines = null, epoch = 0, editEpoch = 0;
  const status = s => { $('status').textContent = s; };
  function clear() {
    result = engines = null; $('download').disabled = $('downloadReport').disabled = $('frame').disabled = true; $('parsed').textContent = '';
    $('original').removeAttribute('src'); $('candidate').removeAttribute('src'); $('report').textContent = ''; $('cam').textContent = ''; $('frameLabel').textContent = '—';
  }
  function dirty() { editEpoch++; clear(); if (verified) status('Directions changed; read and validate again before export.'); }
  function resetAll() {
    verified = null; dirty(); $('identity').textContent = ''; $('directions').disabled = $('validate').disabled = $('planImport').disabled = true;
    $('verify').disabled = !$('recipe').files[0]; $('sourceStatus').textContent = 'Choose one explicit extension motion recipe.'; status('Verify a source recipe first.');
  }
  $('recipe').onchange = () => { epoch++; resetAll(); };
  $('directions').oninput = dirty;
  $('verify').onclick = async () => {
    const n = ++epoch; resetAll(); $('verify').disabled = true; $('sourceStatus').textContent = 'Verifying exact source bytes…';
    try {
      const f = $('recipe').files[0]; if (!f || f.size < 1 || f.size > 1000000) throw Error('Choose one bounded JSON recipe');
      const v = await S.verifySource(new Uint8Array(await f.arrayBuffer())); if (n !== epoch) return;
      verified = v; $('frame').max = v.motion.totalFrames - 1; $('directions').disabled = $('validate').disabled = $('planImport').disabled = false;
      $('sourceStatus').textContent = 'Verified source ' + v.sourceSha256.slice(0, 12) + '… · ' + v.motion.totalFrames + ' frames at ' + v.motion.fps + ' fps · visible layers: ' + v.visibleIds.join(', ');
      $('identity').textContent = JSON.stringify({ sourceSha256: v.sourceSha256, revisionSha256: v.revisionSha256, directionsContext: W.context(v), hiddenIds: v.hiddenIds }, null, 2);
      status('Write the directions, then read and validate them.');
    } catch (e) { if (n === epoch) $('sourceStatus').textContent = 'Source rejected: ' + e.message; }
    finally { if (n === epoch) $('verify').disabled = !$('recipe').files[0]; }
  };
  function preview(f) {
    const a = engines.a.renderFrame(f), b = engines.b.renderFrame(f), c = result.report.camera[f];
    $('original').src = 'data:image/png;base64,' + a.data; $('candidate').src = 'data:image/png;base64,' + b.data; $('frameLabel').textContent = f + ' / ' + (verified.motion.totalFrames - 1);
    $('cam').textContent = c.neutral ? 'Camera neutral at this frame (identical to source)' : 'Camera pan ' + c.panX.toFixed(2) + ', ' + c.panY.toFixed(2) + ' px · zoom ' + c.zoom.toFixed(3) + ' · roll ' + c.roll.toFixed(2) + '° · ' + c.changedLayers + ' layers moved';
  }
  function show(r) {
    const a = ParallaxBridge.baseline(verified.project, verified.motion, 'composite'), b = ParallaxBridge.candidate(verified.project, verified.motion, 'composite', r.prepared);
    result = r; engines = { a, b }; $('frame').value = '0'; preview(0); $('parsed').textContent = JSON.stringify(r.plan, null, 2);
    const shown = { ...r.report }; delete shown.camera; $('report').textContent = JSON.stringify(shown, null, 2);
    $('frame').disabled = $('download').disabled = $('downloadReport').disabled = false;
  }
  $('validate').onclick = () => {
    clear();
    try { show(W.compile(verified, $('directions').value)); status('Directions read; all ' + result.report.framesValidated + ' frames validated. Review, then export this exact plan.'); }
    catch (e) { clear(); status('Directions rejected; no export: ' + e.message); }
  };
  $('planImport').onchange = async () => {
    const v = verified, n = ++editEpoch; clear();
    try {
      const f = $('planImport').files[0]; if (!v || !f || f.size < 1 || f.size > 1000000) throw Error('Choose a bounded plan JSON');
      const q = JSON.parse(dec.decode(new Uint8Array(await f.arrayBuffer()))); if (n !== editEpoch || v !== verified) return;
      const r = W.reopen(v, q); $('directions').value = r.text; status('Plan reopened as written directions (matches this exact source, every frame passes). Read and validate to preview before export.');
    } catch (e) { if (n === editEpoch && v === verified) status('Plan not reopened; nothing exported: ' + e.message); }
    finally { $('planImport').value = ''; }
  };
  $('frame').oninput = () => { if (result) try { preview(Number($('frame').value)); } catch (e) { clear(); status('Preview failed: ' + e.message); } };
  const save = (obj, name) => { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([S.bytes(obj)], { type: 'application/json' })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  $('download').onclick = () => { if (result) save(result.plan, 'Written Camera Plan TEST.json'); };
  $('downloadReport').onclick = () => { if (result) save(result.report, 'Written Camera Report TEST.json'); };
  resetAll();
})();
