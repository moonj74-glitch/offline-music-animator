(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TransitionWindow = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };
  var fin = function (v) { return typeof v === "number" && Number.isFinite(v); };
  var NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
  var CURVES = {
    linear: function (t) { return t; },
    smoothstep: function (t) { return t * t * (3 - 2 * t); },
    smootherstep: function (t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  };

  var own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  var exact=(o,ks)=>o&&typeof o==="object"&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null)&&Reflect.ownKeys(o).length===ks.length&&ks.every(k=>{var d=Object.getOwnPropertyDescriptor(o,k);return d&&d.enumerable&&own(d,"value");});
  var dense=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>{var d=Object.getOwnPropertyDescriptor(a,String(i));return d&&d.enumerable&&own(d,"value");}).every(Boolean);
  function apply(input) {
    if (!exact(input,["poses","joints","boundaries","windows"])) throw new Error("bad input");
    var poses = input.poses, joints = input.joints, boundaries = input.boundaries, windows = input.windows;
    if (!Array.isArray(poses) || poses.length < 2 || poses.length > 480 || !dense(poses)) throw new Error("poses 2..480 dense");
    if (!Array.isArray(joints) || joints.length < 1 || joints.length > 16 || !dense(joints) ||
        new Set(joints).size !== joints.length || joints.some(function (j) { return typeof j !== "string" || ["x","y","__proto__","constructor","prototype"].includes(j) || !NAME.test(j); }))
      throw new Error("joints 1..16 unique safe names");
    var n = poses.length, allCh = ["x", "y"].concat(joints);
    poses.forEach(function (p, f) {
      if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("pose " + f + " not plain object");
      var ks = Object.keys(p);
      if (!exact(p,allCh))
        throw new Error("pose " + f + " must have exactly x,y,joints");
      if (!fin(p.x) || !fin(p.y) || p.x < -1 || p.x > 1 || p.y < -1 || p.y > 1) throw new Error("pose " + f + " root out of [-1,1]");
      joints.forEach(function (j) { if (!fin(p[j]) || p[j] < -180 || p[j] > 180) throw new Error("pose " + f + " joint out of range"); });
    });
    if (!Array.isArray(boundaries) || boundaries.length > 7 || !dense(boundaries) ||
        boundaries.some(function (b, i) { return !isInt(b) || b < 1 || b > n - 1 || (i && b <= boundaries[i - 1]); }))
      throw new Error("boundaries: dense unique ascending ints 1..n-1, max 7");
    if (!Array.isArray(windows) || windows.length < 1 || windows.length > 7 || !dense(windows)) throw new Error("windows 1..7");
    var WKEYS = ["boundary", "before", "after", "strength", "curve", "channels"], usedB = Object.create(null), prevZ = -1, ranges=[];
    windows.forEach(function (w, i) {
      if (!w || typeof w !== "object" || Array.isArray(w)) throw new Error("window " + i);
      var ks = Object.keys(w);
      if (!exact(w,WKEYS))
        throw new Error("window " + i + " exact keys");
      if (!isInt(w.boundary) || boundaries.indexOf(w.boundary) < 0 || usedB[w.boundary]) throw new Error("window " + i + " boundary must be a selected boundary used once");
      usedB[w.boundary] = 1;
      if (i && w.boundary <= windows[i - 1].boundary) throw new Error("windows must ascend by boundary");
      if (!isInt(w.before) || w.before < 1 || w.before > 12 || !isInt(w.after) || w.after < 1 || w.after > 12) throw new Error("window " + i + " before/after 1..12");
      var a = w.boundary - w.before, z = w.boundary + w.after;
      if (a < 0 || z > n - 1) throw new Error("window " + i + " anchors outside pose range");
      if (a <= prevZ) throw new Error("window " + i + " overlaps previous window incl endpoints");
      prevZ = z;
      if (!fin(w.strength) || w.strength < 0 || w.strength > 1) throw new Error("window " + i + " strength [0,1]");
      if (typeof w.curve!=="string" || !own(CURVES,w.curve)) throw new Error("window " + i + " bad curve");
      if (!Array.isArray(w.channels) || !w.channels.length || w.channels.length>allCh.length || !dense(w.channels) || new Set(w.channels).size !== w.channels.length ||
          !w.channels.every(function (c) { return allCh.indexOf(c) >= 0; }))
        throw new Error("window " + i + " channels dense unique subset, >=1");
      ranges.push({a:a,z:z}); // do not mutate supplied windows
    });

    var out = poses.map(function (p) { var q = {}; allCh.forEach(function (c) { q[c] = p[c]; }); return q; }); // fresh copy, no mutation
    var changedSet = {}, reports = [];
    windows.forEach(function (w,i) {
      var a = ranges[i].a, z = ranges[i].z, curve = CURVES[w.curve], changed = [], changedChannels=new Set();
      for (var f = a + 1; f < z; f++) { // interior only; anchors untouched
        var t = (f - a) / (z - a), wgt = w.strength * 16 * t * t * (1 - t) * (1 - t);
        if (wgt === 0) continue;
        var ct = curve(t), did = false;
        w.channels.forEach(function (c) {
          var bridge = out[a][c] + (out[z][c] - out[a][c]) * ct; // anchors are original (never modified)
          var v = bridge===out[f][c] ? out[f][c] : (1 - wgt) * out[f][c] + wgt * bridge;
          var bound=(c==="x"||c==="y")?1:180;if(!fin(v)||Math.abs(v)>bound)throw new Error("computed pose outside allowed control range");
          if (v !== out[f][c]) {did = true;changedChannels.add(c);}
          out[f][c] = v;
        });
        if (did) { changed.push(f); changedSet[f] = 1; }
      }
      reports.push({ boundary: w.boundary, a: a, z: z, strength: w.strength, curve: w.curve,
        channels: w.channels.slice(), changedChannels:w.channels.filter(c=>changedChannels.has(c)), changedFrames: changed });
    });

    return { poses: out, windows: reports, changedFrames: Object.keys(changedSet).map(Number).sort(function (x, y) { return x - y; }),
      method: "transition-window-blend",
      limitations: "finite convex blend only; not an automatic quality score; requires human review; no duration or timing changes" };
  }

  return { apply: apply };
});