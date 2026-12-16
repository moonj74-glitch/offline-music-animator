/* Moon Graphic Focus Direction - TEST. Written depth-focus directions -> the Depth Focus Studio's exact unapproved focus plan.
   Parsing: the supplied FocusDirections module (unchanged). Checking and every-frame margins: the unchanged DepthFocusStudio.compile. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./focus-directions'), require('../Moon Graphic Depth Focus Studio - TEST/focus-core'));
  else root.WrittenFocus = factory(root.FocusDirections, root.DepthFocusStudio);
})(typeof self !== 'undefined' ? self : this, function (D, Fc) {
  'use strict';
  const need = (v, m) => { if (!v) throw Error(m); }, DEC = /^(0|[1-9][0-9]*)(\.[0-9]{1,3})?$/;
  // Parser context comes only from the verified source: its timeline and visible layer IDs.
  const context = v => ({ frames: v.motion.totalFrames, fps: v.motion.fps, visibleIds: Array.from(v.visibleIds) });
  function toPlan(v, camSha, text) {
    const q = D.parse(text, context(v)), p = Fc.draft(v, camSha);
    need(q.frames === p.frames, 'Parsed directions do not match the source timeline');
    p.layers = q.layers.map(l => ({ id: l.id, depth: l.depth })); p.before = q.before; p.after = q.after;
    p.keys = q.keys.map(k => ({ frame: k.frame, focus: k.focus, band: k.band, nearBlur: k.nearBlur, farBlur: k.farBlur, ease: k.ease }));
    return p;
  }
  const compile = (v, cam, camSha, text) => Fc.compile(v, cam, camSha, toPlan(v, camSha, text));
  // Canonical written form; refuses any value the grammar cannot state exactly.
  function word(x, name) { const s = String(x === 0 ? 0 : x); need(DEC.test(s) && Number(s) === x, name + ' ' + s + ' cannot be written exactly (plain decimal, at most 3 decimals)'); return s; }
  function format(p) {
    const lines = ['before ' + p.before + '; after ' + p.after];
    for (const l of p.layers) lines.push('layer ' + l.id + ' depth ' + word(l.depth, 'depth of ' + l.id));
    for (const k of p.keys) lines.push('at frame ' + k.frame + ' focus ' + word(k.focus, 'focus') + ' band ' + word(k.band, 'band') + ' near blur ' + word(k.nearBlur, 'near blur') + ' px far blur ' + word(k.farBlur, 'far blur') + ' px ease ' + k.ease);
    return lines.join('\n') + '\n';
  }
  // Reopen: the studio verifies the plan fully, then its canonical text must parse back to the identical plan.
  function reopen(v, cam, camSha, plan) {
    const r = Fc.compile(v, cam, camSha, plan), text = format(r.plan);
    need(JSON.stringify(toPlan(v, camSha, text)) === JSON.stringify(r.plan), 'Focus plan cannot be reopened as written directions without changing it');
    return { text, plan: r.plan, report: r.report, prepared: r.prepared };
  }
  return Object.freeze({ context, toPlan, compile, format, reopen });
});
