(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MotionContinuity = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };
  var fin = function (v) { return typeof v === "number" && Number.isFinite(v); };
  var r6 = function (v) { return v === null ? null : Math.round(v * 1e6) / 1e6; };
  var NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

  // Integration: exact own JSON fields, dense arrays, deterministic earliest-frame ties.
  var own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  var dense=a=>Array.isArray(a)&&Object.keys(a).length===a.length&&Array.from({length:a.length},(_,i)=>own(a,i)).every(Boolean);
  var exact=(o,ks)=>o&&typeof o==="object"&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null)&&Reflect.ownKeys(o).length===ks.length&&ks.every(k=>own(o,k));
  function analyze(input) {
    if (!exact(input,["poses","fps","width","height","joints","segments"])) throw new Error("bad input");
    var poses = input.poses, fps = input.fps, W = input.width, H = input.height, joints = input.joints, segs = input.segments;
    if (!Array.isArray(poses) || poses.length < 2 || poses.length > 480 || !dense(poses)) throw new Error("poses 2..480");
    if ([24, 25, 30].indexOf(fps) < 0) throw new Error("fps 24/25/30");
    if (!isInt(W) || !isInt(H) || W < 1 || H < 1 || W > 2000 || H > 2000) throw new Error("bad dimensions");
    if (!Array.isArray(joints) || joints.length < 1 || joints.length > 16 || !dense(joints) ||
        new Set(joints).size !== joints.length || joints.some(function (j) { return typeof j !== "string" || ["x","y","__proto__","prototype","constructor"].includes(j) || !NAME.test(j); }))
      throw new Error("joints 1..16 unique safe names, not x/y");
    var n = poses.length, keys = ["x", "y"].concat(joints);
    poses.forEach(function (p, f) {
      if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("pose " + f + " not object");
      var ks = Object.keys(p);
      if (!exact(p,keys)) throw new Error("pose " + f + " exact keys");
      if (!fin(p.x) || !fin(p.y) || p.x < -1 || p.x > 1 || p.y < -1 || p.y > 1) throw new Error("pose " + f + " root out of [-1,1]");
      joints.forEach(function (j) { if (!fin(p[j]) || p[j] < -180 || p[j] > 180) throw new Error("pose " + f + " joint " + j + " out of [-180,180]"); });
    });
    if (!Array.isArray(segs) || segs.length < 1 || segs.length > 8 || !dense(segs)) throw new Error("segments 1..8");
    segs.forEach(function (s, i) {
      if (!exact(s,["action","start","end"]) || typeof s.action !== "string" || !s.action || s.action.length>64 || !isInt(s.start) || !isInt(s.end)) throw new Error("segment " + i + " shape");
      if (s.start !== (i === 0 ? 0 : segs[i - 1].end) || s.end <= s.start) throw new Error("segments must be contiguous ascending");
    });
    if (segs[segs.length - 1].end !== n) throw new Error("segments must cover [0, poses.length)");

    // root position in stage px and per-frame velocities/accelerations (no intermediate rounding)
    var px = poses.map(function (p) { return p.x * W; }), py = poses.map(function (p) { return p.y * H; });
    var vx = [], vy = [], speed = []; // index f = frame f, valid for f>=1
    for (var f = 1; f < n; f++) { vx[f] = (px[f] - px[f - 1]) * fps; vy[f] = (py[f] - py[f - 1]) * fps; speed[f] = Math.hypot(vx[f], vy[f]); }
    var ax = [], ay = [], acc = []; // valid f>=2
    for (f = 2; f < n; f++) { ax[f] = (vx[f] - vx[f - 1]) * fps; ay[f] = (vy[f] - vy[f - 1]) * fps; acc[f] = Math.hypot(ax[f], ay[f]); }
    var jv = Object.create(null), ja = Object.create(null); // per joint, index by frame
    joints.forEach(function (j) {
      jv[j] = []; ja[j] = [];
      for (f = 1; f < n; f++) jv[j][f] = (poses[f][j] - poses[f - 1][j]) * fps;
      for (f = 2; f < n; f++) ja[j][f] = (jv[j][f] - jv[j][f - 1]) * fps;
    });
    function maxJoint(arr, f) { // max abs value + joint, ties -> joints input order
      var best = null, bv = -1;
      joints.forEach(function (j) { var v = Math.abs(arr[j][f]); if (v > bv) { bv = v; best = j; } });
      return { joint: best, value: bv };
    }

    var timeline = [];
    for (f = 1; f < n; f++) {
      var ms = maxJoint(jv, f), ma = f >= 2 ? maxJoint(ja, f) : null;
      timeline.push({ frame: f, rootSpeedPxS: r6(speed[f]), maxJointSpeedDegS: r6(ms.value), joint: ms.joint,
        rootAccelPxS2: f >= 2 ? r6(acc[f]) : null, maxJointAccelDegS2: ma ? r6(ma.value) : null, accelJoint: ma ? ma.joint : null });
    }

    var boundaries = segs.slice(1).map(function (s) {
      var b = s.start, prev = poses[b - 1], cur = poses[b];
      var stepPx = Math.hypot((cur.x - prev.x) * W, (cur.y - prev.y) * H);
      var astep = { joint: null, deg: -1 };
      joints.forEach(function (j) { var d = Math.abs(cur[j] - prev[j]); if (d > astep.deg) astep = { joint: j, deg: d }; });
      function accelAt(fr) {
        if (fr < 2 || fr > n - 1) return null;
        var mj = maxJoint(ja, fr);
        return { rootPxS2: r6(acc[fr]), maxJointDegS2: r6(mj.value), joint: mj.joint };
      }
      return { frame: b, outgoing: segs[segs.indexOf(s) - 1].action, incoming: s.action,
        rootStepPx: r6(stepPx), maxAngleStep: { joint: astep.joint, deg: r6(astep.deg) },
        rootSpeedPxS: r6(speed[b]), maxJointSpeedDegS: r6(maxJoint(jv,b).value), speedJoint: maxJoint(jv,b).joint,
        accelAtBoundary: accelAt(b), accelNextFrame: accelAt(b + 1) };
    });

    function peak(arr,start) { var best=null; for(var f=start;f<n;f++)if(!best||arr[f]>best.value)best={frame:f,value:arr[f]};return best; }
    var sp = peak(speed,1), ac = peak(acc,2);
    function jointPeak(arr,start){var best=null;for(var f=start;f<n;f++){var q=maxJoint(arr,f);if(!best||q.value>best.value)best={frame:f,value:q.value,joint:q.joint};}return best;}
    var jp=jointPeak(jv,1), ap=jointPeak(ja,2);

    return { method: "finite-difference-kinematic-review", fps: fps, frameCount: n, boundaries: boundaries,
      global: { rootPeakSpeed: { frame: sp.frame, pxS: r6(sp.value) }, rootPeakAccel: ac ? { frame: ac.frame, pxS2: r6(ac.value) } : null,
        jointPeakSpeed: { frame: jp.frame, joint: jp.joint, degS: r6(jp.value) },
        jointPeakAccel: ap ? { frame: ap.frame, joint: ap.joint, degS2: r6(ap.value) } : null },
      timeline: timeline };
  }

  return { analyze: analyze };
});