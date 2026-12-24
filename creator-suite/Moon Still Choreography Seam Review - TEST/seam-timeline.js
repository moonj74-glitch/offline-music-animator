/* Vibe subscription helper, locally hardened finite matrix/pivot/role validation and signed maximum; original retained. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SeamTimeline = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };
  var isFiniteNum = function (v) { return typeof v === "number" && Number.isFinite(v); };

  var dense=function(a){return Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&Object.keys(a).length===a.length&&Array.from({length:a.length},(_,i)=>Object.hasOwn(a,i)).every(Boolean);};
  function checkCounts(r, name, frame) {
    var tag = "joint " + name + (frame === -1 ? " rest" : " frame " + frame) + ": ";
    ["eligible","uncovered","overlap","outside","covered"].forEach(function (k) {
      if (!isInt(r[k]) || r[k] < 0) throw new Error(tag + k + " must be a nonnegative integer");
    });
    if (r.eligible !== r.covered + r.uncovered + r.outside) throw new Error(tag + "eligible != covered+uncovered+outside");
    if (r.overlap > r.covered) throw new Error(tag + "overlap > covered");
  }
  function worst(frames, key) { // max count, first frame on ties
    var best = { frame: -1, count: -Infinity };
    frames.forEach(function (f) {
      if (f[key] > best.count) best = { frame: f.frame, count: f[key] };
    });
    return best;
  }

  function scan(input, inspectJoint) {
    if (!input || typeof input !== "object" || typeof inspectJoint !== "function") throw new Error("bad args");
    var w = input.width, h = input.height;
    if (!isInt(w) || !isInt(h) || w < 1 || h < 1 || w > 2000 || h > 2000 || w * h > 1e6)
      throw new Error("bad dimensions");
    var roles = input.roles;
    if (!dense(roles) || roles.length < 2 || roles.length > 16) throw new Error("roles 2..16");
    var roleIndex = Object.create(null), names = Object.create(null);
    roles.forEach(function (r, i) {
      if (!r || typeof r.name !== "string" || !/^[A-Za-z][A-Za-z0-9]{0,25}$/.test(r.name) || names[r.name]) throw new Error("role names must be unique strings");
      names[r.name] = 1; roleIndex[r.name] = i;
      if (!Array.isArray(r.pivot) || r.pivot.length !== 2 || !Array.from(r.pivot).every(isFiniteNum) || r.pivot[0]<0 || r.pivot[0]>=w || r.pivot[1]<0 || r.pivot[1]>=h) throw new Error("bad pivot for " + r.name);
      if (r.parent !== null && (typeof r.parent !== "string" || r.parent===r.name || !roles.some(function (o) { return o && o.name === r.parent; }))) throw new Error("unknown parent " + r.parent);
    });
    roles.forEach(function (r) { // acyclic check
      var seen = Object.create(null), cur = r;
      while (cur && cur.parent !== null) {
        if (seen[cur.name]) throw new Error("cycle at " + cur.name);
        seen[cur.name] = 1; cur = roles[roleIndex[cur.parent]];
      }
    });
    var layerNames = Object.keys(input.layers || {});
    if (layerNames.length !== roles.length || !roles.every(function (r) { return layerNames.indexOf(r.name) >= 0; }))
      throw new Error("layers must have exactly the role names");
    roles.forEach(function (r) {
      var L = input.layers[r.name];
      if (!(L instanceof Uint8ClampedArray) || L.length !== w * h * 4) throw new Error("bad layer for " + r.name);
    });
    var matrices = input.matrices;
    if (!dense(matrices) || matrices.length < 1 || matrices.length > 480) throw new Error("matrices 1..480 frames");
    matrices.forEach(function (m, f) {
      if (!m || typeof m !== "object" || Object.keys(m).length!==roles.length || !roles.every(r=>Object.hasOwn(m,r.name))) throw new Error("bad matrix frame " + f);
      roles.forEach(function (r) {
        var a = m[r.name];
        if (!Array.isArray(a) || a.length !== 6 || !Array.from(a).every(isFiniteNum) || Math.abs(a[0]*a[3]-a[1]*a[2])<=1e-9) throw new Error("bad affine for " + r.name + " frame " + f);
      });
    });
    var selected = input.selected;
    var roots = roles.filter(function (r) { return r.parent !== null; }).map(function (r) { return r.name; });
    if (!dense(selected) || selected.length < 1 || selected.length > 15 ||
        new Set(selected).size !== selected.length ||
        !selected.every(function (s) { return roots.indexOf(s) >= 0; }))
      throw new Error("selected must be 1..15 unique non-root child names");
    var radius = input.radius;
    if (!isInt(radius) || radius < 4 || radius > 24) throw new Error("radius 4..24");

    var identity = Object.create(null);
    roles.forEach(function (r) { identity[r.name] = [1, 0, 0, 1, 0, 0]; });
    var joints = selected.map(function (name) {
      var cIdx = roleIndex[name], child = roles[cIdx], pIdx = roleIndex[child.parent];
      var owner = new Int16Array(w * h).fill(-1); // one reusable buffer per joint
      var cL = input.layers[name], pL = input.layers[child.parent];
      var cx = child.pivot[0], cy = child.pivot[1], r2 = radius * radius;
      for (var y = Math.max(0,Math.floor(cy-radius)); y <= Math.min(h-1,Math.ceil(cy+radius)); y++) for (var x = Math.max(0,Math.floor(cx-radius)); x <= Math.min(w-1,Math.ceil(cx+radius)); x++) {
        var dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > r2) continue;
        var i = (y * w + x) * 4 + 3, pA = pL[i], cA = cL[i];
        if (pA >= 128) owner[y * w + x] = pIdx;
        else if (cA >= 128) owner[y * w + x] = cIdx;
      }
      var part = { owner: owner, layers: input.layers };
      var rest = inspectJoint(part, w, h, roles, name, identity, radius);
      checkCounts(rest, name, -1);
      var eligible = rest.eligible, frames = [];
      matrices.forEach(function (m, f) {
        var r = inspectJoint(part, w, h, roles, name, m, radius);
        checkCounts(r, name, f);
        if (r.eligible !== eligible) throw new Error("joint " + name + " frame " + f + ": eligible changed");
        frames.push({ frame: f, eligible: r.eligible, uncovered: r.uncovered, overlap: r.overlap,
                      outside: r.outside, covered: r.covered, overlapDelta: r.overlap - rest.overlap });
      });
      return { name: name, parent: child.parent, rest: rest, frames: frames, summary: {
        worstUncovered: worst(frames, "uncovered"),
        worstOverlapDelta: worst(frames, "overlapDelta"),
        worstOutside: worst(frames, "outside"),
        framesWithUncovered: frames.filter(function (f) { return f.uncovered > 0; }).length,
        framesWithIncreasedOverlap: frames.filter(function (f) { return f.overlapDelta > 0; }).length,
        framesOutside: frames.filter(function (f) { return f.outside > 0; }).length
      } };
    });
    return { method: "registered-alpha-pair-union-proxy", radius: radius, frameCount: matrices.length, joints: joints };
  }

  return { scan: scan };
});