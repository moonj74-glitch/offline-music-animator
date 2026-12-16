/* Moon Graphic Depth Focus Studio - TEST. Artist depth-of-field on the parallax camera's current timed scene.
   Focus math: Perplexity DepthFocus (unchanged). Pixels: Vibe/GPT PremultipliedBlur (unchanged). Scene: base ParallaxStudio compile.
   Draw order: the same plate -> visible motifs in stack order -> atmosphere sequence as the base studio's verified redraw. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./depth-focus'), require('./premultiplied-blur'), require('../Moon Graphic Parallax Studio - TEST/parallax-core'));
  else root.DepthFocusStudio = factory(root.DepthFocus, root.PremultipliedBlur, root.ParallaxStudio);
})(typeof self !== 'undefined' ? self : this, function (DF, PB, S) {
  'use strict';
  const KIND = 'moon-graphic-depth-focus-plan-test', REPORT = 'moon-graphic-depth-focus-report-test', HEX = /^[0-9a-f]{64}$/;
  const BUDGET = Object.freeze({ maxStagePixels: 1_000_000, maxFocusLayers: 8, maxBlurPixelWork: 100_000_000 });
  const need = (v, m) => { if (!v) throw Error(m); };
  const plain = (o, ks, n) => { need(o && typeof o === 'object' && !Array.isArray(o) && Object.getPrototypeOf(o) === Object.prototype && Reflect.ownKeys(o).length === ks.length && ks.every(k => { const d = Object.getOwnPropertyDescriptor(o, k); return d && 'value' in d && d.enumerable; }), 'Invalid ' + n + ' (exact fields: ' + ks.join(',') + ')'); };
  const PLAN = ['schemaVersion', 'kind', 'approved', 'source', 'cameraPlanSha256', 'fps', 'frames', 'width', 'height', 'layers', 'before', 'after', 'keys'];
  const um = x => Math.round(x * 1e6) / 1e6, quantize = r => Math.round(r); // explicit: nearest integer, .5 rounds up; raw and effective are both reported

  // cam = ParallaxStudio.compile(v, cameraPlan) result; camSha = SHA-256 of the exact camera plan bytes.
  function compile(v, cam, camSha, plan) {
    need(v && cam && cam.prepared && S.bound(cam.prepared, v.project, v.motion), 'Camera plan was not compiled against this verified source');
    need(typeof camSha === 'string' && HEX.test(camSha) && cam.plan.source.sha256 === v.sourceSha256, 'Camera plan hash required');
    plain(plan, PLAN, 'focus plan envelope');
    need(plan.schemaVersion === 1 && plan.kind === KIND && plan.approved === false, 'Focus plan must be the exact unapproved TEST kind');
    plain(plan.source, ['sha256', 'revisionSha256'], 'focus plan source');
    need(plan.source.sha256 === v.sourceSha256 && plan.source.revisionSha256 === v.revisionSha256, 'Focus plan is bound to a different source recipe or revision');
    need(plan.cameraPlanSha256 === camSha, 'Focus plan is bound to a different camera plan');
    const W = v.project.scene.width, H = v.project.scene.height, T = v.motion.totalFrames;
    need(plan.fps === v.motion.fps && plan.frames === T && plan.width === W && plan.height === H, 'Focus plan timeline/stage does not match the source');
    need(W * H <= BUDGET.maxStagePixels, 'Over budget: stage ' + W * H + ' pixels > ' + BUDGET.maxStagePixels);
    need(Array.isArray(plan.layers) && plan.layers.length <= BUDGET.maxFocusLayers, 'Over budget: at most ' + BUDGET.maxFocusLayers + ' focus layers');
    const visible = new Set(v.visibleIds);
    for (const l of plan.layers) { plain(l, ['id', 'depth'], 'focus layer'); need(visible.has(l.id), 'Focus layer ' + l.id + ' is not a visible source layer'); }
    const F = DF.compile({ frames: T, layers: plan.layers, keys: plan.keys, before: plan.before, after: plan.after }); // validates depths, keys, modes
    const depth = new Map(plan.layers.map(l => [l.id, l.depth])), frames = [], radii = [];
    let blurOps = 0, minMargin = Infinity, minAt = null, maxR = 0;
    for (let f = 0; f < T; f++) {
      const s = F.sample(f), scene = cam.prepared.scene(f, 'after'), map = new Map(), rows = [];
      for (const l of scene.layers) {
        if (!depth.has(l.id)) continue;
        need(l.visible, 'Focus layer ' + l.id + ' is hidden at frame ' + f);
        const raw = F.radius(f, l.id), eff = quantize(raw), m = l.motif;
        need(Number.isInteger(eff) && eff >= 0 && eff <= 12, 'Effective radius out of range');
        let margin = null;
        if (eff > 0) { // box blur spreads exactly eff px along each axis; conservative motif extent from the base studio's measured table
          margin = Math.min(m.x, W - m.x, m.y, H - m.y) - (S.EXTENT[m.type] * m.size / 2 + S.AA_PX) - eff;
          need(margin >= 0, `Blurred extent margin failed for ${l.id} at frame ${f} (radius ${eff}, ${margin.toFixed(2)} px; rejected before display)`);
          if (margin < minMargin) { minMargin = margin; minAt = { frame: f, id: l.id }; }
          blurOps++; map.set(l.id, eff); if (eff > maxR) maxR = eff;
        }
        rows.push({ id: l.id, depth: depth.get(l.id), rawRadius: raw, effectiveRadius: eff, blurredMarginPx: margin === null ? null : um(margin) });
      }
      frames.push({ frame: f, focusEnabled: s.enabled, focus: s.focus, band: s.band, nearBlur: s.nearBlur, farBlur: s.farBlur, blurredLayers: map.size, layers: rows });
      radii.push(map);
    }
    const work = blurOps * W * H;
    need(work <= BUDGET.maxBlurPixelWork, 'Over budget: blur work ' + work + ' pixels > ' + BUDGET.maxBlurPixelWork);
    const clean = { schemaVersion: 1, kind: KIND, approved: false, source: { sha256: plan.source.sha256, revisionSha256: plan.source.revisionSha256 }, cameraPlanSha256: camSha,
      fps: plan.fps, frames: T, width: W, height: H, layers: plan.layers.map(l => ({ id: l.id, depth: l.depth })), before: plan.before, after: plan.after,
      keys: plan.keys.map(k => ({ frame: k.frame, focus: k.focus, band: k.band, nearBlur: k.nearBlur, farBlur: k.farBlur, ease: k.ease })) };
    const report = { schemaVersion: 1, kind: REPORT, approved: false, source: clean.source, cameraPlanSha256: camSha, fps: clean.fps, frames: T, width: W, height: H,
      focusLayers: clean.layers, unselectedVisibleIds: v.visibleIds.filter(id => !depth.has(id)), framesValidated: T,
      framesWithBlur: radii.filter(m => m.size).length, sharpFrames: radii.map((m, i) => m.size ? -1 : i).filter(i => i >= 0),
      blurOps, blurPixelWork: work, maxEffectiveRadius: maxR, minimumBlurredMarginPx: blurOps ? um(minMargin) : null, marginRounding: 'margins reported to 1e-6 px (the camera sin/cos can differ by 1 ulp between JavaScript engines); decisions use the unrounded value', minimumMarginAt: minAt,
      quantization: 'effective radius = Math.round(raw), nearest integer (.5 up); radius 0 draws the motif directly',
      marginMethod: 'blurred layers only: base studio measured per-type extent (empirical raster, rounded up) × size/2 + ' + S.AA_PX + ' px + effective radius, every frame; reject, never clamp',
      scene: 'ParallaxStudio camera-applied current timed scene, unchanged geometry, opacity and order', budget: BUDGET,
      overlapNote: 'Unselected and sharp layers are drawn exactly as before, but pixels where a blurred layer overlaps them change by design',
      perFrame: frames, movieRendered: false };
    const prepared = Object.freeze({ report, radii(f) { need(Number.isInteger(f) && f >= 0 && f < T, 'Frame outside timeline'); return new Map(radii[f]); }, scene: f => cam.prepared.scene(f, 'after') });
    return { plan: clean, report, prepared };
  }

  // Browser only. Same sequence as the base studio's verified redraw; a radius>0 layer alone goes through scratch + blur.
  function renderComposite(v, prepared, f, opt) {
    const W = v.project.scene.width, H = v.project.scene.height, scene = prepared.scene(f), radii = opt && opt.sharp ? new Map() : prepared.radii(f);
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, c = mk(), pl = mk(), g = c.getContext('2d', { willReadFrequently: true });
    pl.getContext('2d', { willReadFrequently: true }); FoundryProject.drawPlate(pl, v.project);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.drawImage(pl, 0, 0);
    let probe = null;
    for (const l of scene.layers) {
      if (!l.visible) continue;
      const r = radii.get(l.id) || 0;
      if (!r) { MotifLib.drawMotif(g, l.motif); continue; }
      const s = mk(), sg = s.getContext('2d', { willReadFrequently: true }); MotifLib.drawMotif(sg, l.motif);
      const before = sg.getImageData(0, 0, W, H).data, out = PB.box({ width: W, height: H, rgba: before, radius: r });
      if (opt && opt.probe === l.id) probe = { id: l.id, radius: r, before: b64(before), after: b64(out) };
      sg.putImageData(new ImageData(out, W, H), 0, 0);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.drawImage(s, 0, 0); g.restore();
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
    if (v.project.atmosphere) AtmosphereEngine.drawAtmosphere(g, { ...v.project.atmosphere, frame: f, totalFrames: v.motion.totalFrames });
    const u = c.toDataURL('image/png'); return { data: u.slice(u.indexOf(',') + 1), canvas: c, probe };
  }
  function b64(a) { let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return btoa(s); }
  // Pixels a blurred layer can touch: square box around the motif's conservative extent plus its radius and 1 px.
  function affected(prepared, f, W, H) {
    const scene = prepared.scene(f), r = prepared.radii(f), boxes = [];
    for (const l of scene.layers) if (r.get(l.id)) { const m = l.motif, e = S.EXTENT[m.type] * m.size / 2 + S.AA_PX + r.get(l.id) + 1; boxes.push([Math.floor(m.x - e), Math.floor(m.y - e), Math.ceil(m.x + e), Math.ceil(m.y + e)]); }
    return boxes;
  }
  function draft(v, camSha) {
    return { schemaVersion: 1, kind: KIND, approved: false, source: { sha256: v.sourceSha256, revisionSha256: v.revisionSha256 }, cameraPlanSha256: camSha, fps: v.motion.fps,
      frames: v.motion.totalFrames, width: v.project.scene.width, height: v.project.scene.height, layers: [], before: 'off', after: 'hold', keys: [] };
  }
  return Object.freeze({ KIND, REPORT, BUDGET, compile, renderComposite, affected, draft, quantize });
});
