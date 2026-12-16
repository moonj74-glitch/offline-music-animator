/* Moon Graphic Parallax Studio - TEST. Source-bound camera plan over the CURRENT timed motif geometry of an exact
   Music Motif Extension motion recipe. Uses the unchanged ParallaxCamera module for all camera math. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const d = '../Moon Foundry Music Motif Extension - TEST/';
    module.exports = factory(require('./parallax-camera'), require(d + 'extension-recipe'), require(d + 'motion'), require(d + 'layout'), require(d + 'motifs'));
  } else root.ParallaxStudio = factory(root.ParallaxCamera, root.MusicExtensionRecipe, root.GraphicMotion, root.GraphicLayout, root.MotifLib);
})(typeof self !== 'undefined' ? self : this, function (K, E, A, L, M) {
  'use strict';
  const KIND = 'moon-graphic-parallax-plan-test', REPORT = 'moon-graphic-parallax-report-test', GEO = ['x', 'y', 'size', 'rotation'];
  // Per-type extent as a multiple of size/2: measured maximum (Motif Extent Measurement TEST.json) rounded UP to 0.05.
  const EXTENT = Object.freeze({ star: 1, moon: .95, sun: 1.05, cloud: 1.05, tree: 1.15, flower: .95, leaf: 1, snowflake: 1.1, butterfly: 1.1,
    lantern: 1, planet: 1.15, musicNote: 1.1, crystal: 1, wave: 1.15, comet: 1.3, heart: .9, microphone: 1, vinylRecord: .95, headphones: 1.15,
    speaker: 1.1, keyboard: 1.1, guitar: 1.1, drum: 1.1, cassette: 1.1 });
  const AA_PX = 2, MAX_BYTES = 1000000;
  const need = (v, m) => { if (!v) throw Error(m); }, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), copy = o => JSON.parse(JSON.stringify(o));
  const num = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;
  const exact = (o, keys) => o !== null && typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype && Reflect.ownKeys(o).length === keys.length &&
    keys.every(k => { const d = Object.getOwnPropertyDescriptor(o, k); return d && d.enumerable && Object.hasOwn(d, 'value'); });
  const dense = (a, min, max) => Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype && a.length >= min && a.length <= max &&
    Reflect.ownKeys(a).length === a.length + 1 && Array.from({ length: a.length }, (_, i) => { const d = Object.getOwnPropertyDescriptor(a, String(i)); return d && d.enumerable && Object.hasOwn(d, 'value'); }).every(Boolean);
  const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { for (const v of Object.values(o)) freeze(v); Object.freeze(o); } return o; };
  const enc = new TextEncoder(), utf = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const bytes = o => enc.encode(JSON.stringify(o, null, 2) + '\n');
  const sha = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(n => n.toString(16).padStart(2, '0')).join('');
  const verified = new WeakSet(), prepareds = new WeakMap();

  // Accepts only the explicit extension motion envelope; hash is of the exact raw bytes.
  async function verifySource(raw) {
    need(raw instanceof Uint8Array && raw.length > 0 && raw.length <= MAX_BYTES, 'Choose one bounded Music Motif Extension motion JSON');
    const own = new Uint8Array(raw), text = utf.decode(own), obj = JSON.parse(text);
    need(obj && obj.kind === E.MOTION, 'Expected an explicit ' + E.MOTION + ' recipe (project-only and older recipes are not camera sources)');
    const s = E.unpack(obj); need(s.motion, 'Recipe has no motion timeline');
    const revision = await sha(enc.encode(JSON.stringify({ project: s.project, motion: s.motion })));
    const layers = s.project.scene.layers;
    return (v => (verified.add(v), v))(freeze({ sourceSha256: await sha(own), revisionSha256: revision, project: s.project, motion: s.motion,
      visibleIds: layers.filter(l => l.visible).map(l => l.id), hiddenIds: layers.filter(l => !l.visible).map(l => l.id) }));
  }

  function normalizedPlan(v, q) {
    need(verified.has(v), 'Verify the exact source recipe first');
    const sc = v.project.scene, w = sc.width, h = sc.height, T = v.motion.totalFrames;
    need(exact(q, ['schemaVersion', 'kind', 'approved', 'source', 'fps', 'frames', 'width', 'height', 'layers', 'pivot', 'before', 'after', 'keys']) &&
      q.schemaVersion === 1 && q.kind === KIND && q.approved === false, 'Invalid parallax plan envelope (exact unapproved fields required)');
    need(exact(q.source, ['sha256', 'revisionSha256']) && q.source.sha256 === v.sourceSha256 && q.source.revisionSha256 === v.revisionSha256, 'Plan is bound to a different source recipe or revision');
    need(q.fps === v.motion.fps && q.frames === T && q.width === w && q.height === h, 'Plan timeline or stage size differs from the source');
    need(dense(q.layers, 1, 32), 'Select 1-32 layers, each with an explicit depth');
    const seen = new Set();
    for (const [i, l] of q.layers.entries()) {
      need(exact(l, ['id', 'depth']), 'Layer ' + i + ' needs exactly id and depth');
      need(typeof l.id === 'string' && !seen.has(l.id), 'Duplicate or invalid selected layer id at ' + i); seen.add(l.id);
      need(sc.layers.some(x => x.id === l.id), 'Selected layer ' + l.id + ' is not in the source scene');
      need(v.visibleIds.includes(l.id), 'Selected layer ' + l.id + ' is hidden; only visible layers can be selected');
      need(num(l.depth, 0, 1), 'Layer ' + l.id + ' needs an explicit depth 0..1 (no inferred depths)');
    }
    need(exact(q.pivot, ['x', 'y']) && num(q.pivot.x, 0, w) && num(q.pivot.y, 0, h), 'Artist pivot must be on the stage');
    need(['neutral', 'hold'].includes(q.before) && ['neutral', 'hold'].includes(q.after), 'Choose neutral or hold before the first and after the last key');
    need(dense(q.keys, 1, 64), 'Choose 1-64 camera keys');
    for (const [i, k] of q.keys.entries()) need(exact(k, ['frame', 'panX', 'panY', 'zoom', 'roll', 'ease']), 'Key ' + i + ' needs exactly frame, panX, panY, zoom, roll, ease');
    return freeze(copy(q));
  }

  function radius(m) { return EXTENT[m.type] * m.size / 2 + AA_PX; }

  function compile(v, plan) {
    const q = normalizedPlan(v, plan), { project, motion } = v, sc = project.scene, w = sc.width, h = sc.height;
    let cam;
    try { cam = K.compile({ width: w, height: h, frames: q.frames, layers: q.layers.map(l => ({ id: l.id, depth: l.depth })), keys: q.keys.map(k => ({ ...k })), pivot: { ...q.pivot }, before: q.before, after: q.after }); }
    catch (e) { throw Error('Camera rejected: ' + e.message); }
    const depth = new Map(q.layers.map(l => [l.id, l.depth])), before = [], after = [], rows = [];
    let changedFrames = 0, changedLayerFrames = 0, neutralFrames = 0, margin = Infinity, marginAt = null;
    for (let f = 0; f < q.frames; f++) {
      const base = A.animate(sc, { ...motion, frame: f }), out = copy(base), c = cam.sample(f);
      const neutral = c.panX === 0 && c.panY === 0 && c.zoom === 1 && c.roll === 0;
      need(eq(Object.keys(out), Object.keys(sc)) && ['schemaVersion', 'kind', 'approved', 'width', 'height', 'background'].every(k => out[k] === sc[k]) && out.layers.length === sc.layers.length, 'Timed scene envelope differs from source at frame ' + f);
      let changed = 0;
      for (let i = 0; i < out.layers.length; i++) {
        const l = out.layers[i], b = base.layers[i];
        need(l.id === sc.layers[i].id, 'Layer order changed at frame ' + f);
        if (!depth.has(l.id)) continue;
        const g0 = { x: b.motif.x, y: b.motif.y, size: b.motif.size, rotation: b.motif.rotation };
        let g; try { g = cam.transform(f, l.id, g0); } catch (e) { throw Error('Layer ' + l.id + ' timed geometry rejected by camera at frame ' + f + ': ' + e.message); }
        for (const n of GEO) l.motif[n] = g[n] === 0 ? 0 : g[n]; // keep field order; normalise -0
        const mv = M.validateMotif(l.motif); need(mv.valid, 'Invalid camera geometry for ' + l.id + ' at frame ' + f + ': ' + (mv.errors || []).join('; '));
        const r = radius(l.motif), m = Math.min(l.motif.x - r, l.motif.y - r, w - l.motif.x - r, h - l.motif.y - r);
        need(m >= 0, 'Conservative stage margin failed for ' + l.id + ' at frame ' + f + ' (' + m.toFixed(2) + ' px; rejected, not clamped)');
        if (m < margin) { margin = m; marginAt = { frame: f, id: l.id }; }
        const a = { ...b.motif }, z = { ...l.motif }; for (const n of GEO) { delete a[n]; delete z[n]; }
        need(eq({ ...b, motif: a }, { ...l, motif: z }), 'Non-geometric field changed for ' + l.id + ' at frame ' + f);
        if (!eq(b, l)) changed++;
      }
      for (let i = 0; i < out.layers.length; i++) if (!depth.has(out.layers[i].id)) need(eq(out.layers[i], base.layers[i]), 'Unselected layer changed at frame ' + f);
      const vs = L.validateScene(out); need(vs.ok, 'Invalid candidate scene at frame ' + f + ': ' + vs.errors.join('; '));
      if (neutral) { neutralFrames++; need(eq(out, base), 'Neutral camera frame ' + f + ' is not identical to the source frame'); }
      if (changed) { changedFrames++; changedLayerFrames += changed; }
      before.push(JSON.stringify(base)); after.push(JSON.stringify(out)); rows.push({ frame: f, ...c, neutral, changedLayers: changed });
    }
    const report = freeze({ schemaVersion: 1, kind: REPORT, approved: false, source: { ...q.source }, fps: q.fps, frames: q.frames, width: w, height: h,
      selected: q.layers.map(l => ({ id: l.id, depth: l.depth })), unselectedIds: sc.layers.map(l => l.id).filter(id => !depth.has(id)),
      pivot: { ...q.pivot }, before: q.before, after: q.after, keyFrames: q.keys.map(k => k.frame), framesValidated: q.frames, neutralFrames, changedFrames, changedLayerFrames,
      minimumConservativeMarginPx: margin === Infinity ? null : margin, minimumMarginAt: marginAt,
      boundsMethod: 'per-type measured extent (rounded up to 0.05) × size/2 + ' + AA_PX + ' px, every selected layer, every frame; reject, never clamp',
      geometrySource: 'current timed motif geometry from the source GraphicMotion.animate on each frame (not rest geometry)',
      preserved: 'unselected layers exact; selected layers change only x, y, size, rotation; animated opacity, artwork fields, ids, order, scene envelope, environment and timeline unchanged',
      camera: rows, movieRendered: false });
    const prepared = Object.freeze({ report,
      apply(base, f) { need(Number.isInteger(f) && f >= 0 && f < before.length, 'Frame outside verified timeline'); need(JSON.stringify(base) === before[f], 'Actual timed source frame differs from the verified frame'); return JSON.parse(after[f]); },
      scene(f, which) { need(Number.isInteger(f) && f >= 0 && f < before.length, 'Frame outside verified timeline'); return JSON.parse((which === 'before' ? before : after)[f]); } });
    prepareds.set(prepared, JSON.stringify({ project, motion }));
    return { prepared, plan: q, report };
  }
  function bound(pre, project, motion) { return prepareds.get(pre) === JSON.stringify({ project, motion }); }
  function draft(v) { // editable starting point only: neutral camera, nothing selected (no inferred depths)
    need(verified.has(v), 'Verify the exact source recipe first');
    const s = v.project.scene;
    return { schemaVersion: 1, kind: KIND, approved: false, source: { sha256: v.sourceSha256, revisionSha256: v.revisionSha256 }, fps: v.motion.fps, frames: v.motion.totalFrames,
      width: s.width, height: s.height, layers: [], pivot: { x: s.width / 2, y: s.height / 2 }, before: 'neutral', after: 'hold',
      keys: [{ frame: 0, panX: 0, panY: 0, zoom: 1, roll: 0, ease: 'linear' }, { frame: v.motion.totalFrames - 1, panX: 0, panY: 0, zoom: 1, roll: 0, ease: 'hold' }] };
  }
  return Object.freeze({ KIND, REPORT, EXTENT, AA_PX, verifySource, compile, bound, draft, bytes, sha });
});
