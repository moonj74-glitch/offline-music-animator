/* Moon Graphic Camera Direction - TEST. Written camera directions -> the base Parallax Studio's exact plan envelope.
   Parsing is the supplied CameraDirections module; validation, every-frame margins and source rules are the unchanged
   base ParallaxStudio. This file only connects them and adds canonical text for reopening a plan. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./camera-directions'), require('../Moon Graphic Parallax Studio - TEST/parallax-core'));
  else root.WrittenCamera = factory(root.CameraDirections, root.ParallaxStudio);
})(typeof self !== 'undefined' ? self : this, function (D, S) {
  'use strict';
  const need = (v, m) => { if (!v) throw Error(m); }, NUM = /^-?(0|[1-9][0-9]{0,6})(\.[0-9]{1,3})?$/;

  // Parser context comes only from the verified source: stage, timeline and its visible layer IDs.
  function context(v) {
    const s = v.project.scene;
    return { width: s.width, height: s.height, frames: v.motion.totalFrames, fps: v.motion.fps, visibleIds: Array.from(v.visibleIds) };
  }
  function toPlan(v, text) {
    const c = context(v), q = D.parse(text, c);
    need(q.width === c.width && q.height === c.height && q.frames === c.frames, 'Parsed directions do not match the source stage/timeline');
    return { schemaVersion: 1, kind: S.KIND, approved: false, source: { sha256: v.sourceSha256, revisionSha256: v.revisionSha256 }, fps: c.fps, frames: c.frames,
      width: c.width, height: c.height, layers: q.layers.map(l => ({ id: l.id, depth: l.depth })), pivot: { x: q.pivot.x, y: q.pivot.y }, before: q.before, after: q.after,
      keys: q.keys.map(k => ({ frame: k.frame, panX: k.panX, panY: k.panY, zoom: k.zoom, roll: k.roll, ease: k.ease })) };
  }
  function compile(v, text) { const plan = toPlan(v, text), r = S.compile(v, plan); return { plan: r.plan, report: r.report, prepared: r.prepared }; }

  // Canonical written form of a plan; refuses values the written grammar cannot state exactly.
  function word(x, name) { const s = String(x === 0 ? 0 : x); need(NUM.test(s) && Number(s) === x, name + ' ' + s + ' cannot be written exactly (plain decimal, at most 3 decimals)'); return s; }
  function format(q) {
    const lines = ['pivot x ' + word(q.pivot.x, 'pivot x') + ' y ' + word(q.pivot.y, 'pivot y') + ' px; before ' + q.before + '; after ' + q.after];
    for (const l of q.layers) lines.push('layer ' + l.id + ' depth ' + word(l.depth, 'depth of ' + l.id));
    for (const k of q.keys) lines.push('at frame ' + k.frame + ' pan x ' + word(k.panX, 'pan x') + ' y ' + word(k.panY, 'pan y') + ' px zoom ' + word(k.zoom, 'zoom') + ' roll ' + word(k.roll, 'roll') + ' deg ease ' + k.ease);
    return lines.join('\n') + '\n';
  }
  // Reopen an exported plan: base studio verifies it fully, then its canonical text must parse back to the identical plan.
  function reopen(v, plan) {
    const r = S.compile(v, plan), text = format(r.plan);
    need(JSON.stringify(toPlan(v, text)) === JSON.stringify(r.plan), 'Plan cannot be reopened as written directions without changing it');
    return { text, plan: r.plan, report: r.report, prepared: r.prepared };
  }
  return Object.freeze({ context, toPlan, compile, format, reopen });
});
