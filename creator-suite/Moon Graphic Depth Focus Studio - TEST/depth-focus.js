(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else if (typeof define === "function" && define.amd) define([], factory);
  else root.DepthFocus = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  var EASES = ["linear", "smoothstep", "hold"];
  var MODES = ["off", "hold"];
  var PARAMS = ["focus", "band", "nearBlur", "farBlur"];

  function bad(msg) { throw new TypeError("DepthFocus: " + msg); }
  function inRange(v, lo, hi) { return typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi; }

  function exact(obj, fields, name) {
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) bad(name + " must be a plain object");
    var p = Object.getPrototypeOf(obj);
    if (p !== Object.prototype && p !== null) bad(name + " must be a plain object");
    var keys = Reflect.ownKeys(obj);
    if (keys.length !== fields.length) bad(name + " must have exactly fields: " + fields.join(","));
    fields.forEach(function (f) {
      var d = Object.getOwnPropertyDescriptor(obj, f);
      if (!d || !("value" in d) || !d.enumerable) bad(name + " missing own enumerable data field " + f);
    });
  }

  function dense(arr, min, max, name) {
    if (!Array.isArray(arr)) bad(name + " must be an array");
    if (arr.length < min || arr.length > max) bad(name + " length must be " + min + ".." + max);
    var proto = Object.getPrototypeOf(arr);
    if (proto !== Array.prototype) bad(name + " must be a plain array");
    if (Reflect.ownKeys(arr).length !== arr.length + 1) bad(name + " must be dense with no extra properties");
    for (var i = 0; i < arr.length; i++) {
      var d = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!d || !("value" in d) || !d.enumerable) bad(name + "[" + i + "] must be an own enumerable data element");
    }
  }

  function compile(spec) {
    exact(spec, ["frames", "layers", "keys", "before", "after"], "spec");
    var frames = spec.frames;
    if (!Number.isInteger(frames) || frames < 2 || frames > 240) bad("frames must be integer 2..240");
    if (MODES.indexOf(spec.before) < 0) bad("before must be off|hold");
    if (MODES.indexOf(spec.after) < 0) bad("after must be off|hold");
    var before = spec.before, after = spec.after;

    dense(spec.layers, 1, 32, "layers");
    var depths = new Map();
    spec.layers.forEach(function (l, i) {
      var n = "layers[" + i + "]";
      exact(l, ["id", "depth"], n);
      if (typeof l.id !== "string" || !ID_RE.test(l.id)) bad(n + ".id must be 1..64 of A-Z a-z 0-9 - _");
      if (depths.has(l.id)) bad("duplicate layer id " + l.id);
      if (!inRange(l.depth, 0, 1)) bad(n + ".depth must be finite 0..1");
      depths.set(l.id, l.depth);
    });

    dense(spec.keys, 1, 64, "keys");
    var keys = spec.keys.map(function (k, i) {
      var n = "keys[" + i + "]";
      exact(k, ["frame", "focus", "band", "nearBlur", "farBlur", "ease"], n);
      if (!Number.isInteger(k.frame) || k.frame < 0 || k.frame > frames - 1) bad(n + ".frame must be integer 0..frames-1");
      if (!inRange(k.focus, 0, 1)) bad(n + ".focus must be finite 0..1");
      if (!inRange(k.band, 0, 0.5)) bad(n + ".band must be finite 0..0.5");
      if (!inRange(k.nearBlur, 0, 12)) bad(n + ".nearBlur must be finite 0..12");
      if (!inRange(k.farBlur, 0, 12)) bad(n + ".farBlur must be finite 0..12");
      if (EASES.indexOf(k.ease) < 0) bad(n + ".ease must be linear|smoothstep|hold");
      return Object.freeze({ frame: k.frame, focus: k.focus, band: k.band, nearBlur: k.nearBlur, farBlur: k.farBlur, ease: k.ease });
    });
    for (var i = 1; i < keys.length; i++) {
      if (keys[i].frame <= keys[i - 1].frame) bad("key frames must be strictly ascending");
    }
    if (keys[keys.length - 1].ease !== "hold") bad("final key ease must be hold");
    Object.freeze(keys);

    function checkFrame(f) {
      if (!Number.isInteger(f) || f < 0 || f > frames - 1) bad("frame must be integer 0.." + (frames - 1));
    }
    function from(k) {
      return Object.freeze({ enabled: true, focus: k.focus, band: k.band, nearBlur: k.nearBlur, farBlur: k.farBlur });
    }
    var OFF = Object.freeze({ enabled: false, focus: null, band: null, nearBlur: 0, farBlur: 0 });

    function sample(f) {
      checkFrame(f);
      var first = keys[0], last = keys[keys.length - 1];
      if (f < first.frame) return before === "hold" ? from(first) : OFF;
      if (f > last.frame) return after === "hold" ? from(last) : OFF;
      if (f === last.frame) return from(last);
      var lo = 0;
      for (var j = 0; j < keys.length - 1; j++) {
        if (keys[j].frame <= f) lo = j; else break;
      }
      var a = keys[lo], b = keys[lo + 1];
      if (a.ease === "hold" || f === a.frame) return from(a);
      var t = (f - a.frame) / (b.frame - a.frame);
      if (a.ease === "smoothstep") t = t * t * (3 - 2 * t);
      var out = { enabled: true };
      PARAMS.forEach(function (p) { out[p] = a[p] + (b[p] - a[p]) * t + 0; });
      return Object.freeze(out);
    }

    function radius(f, layerId) {
      checkFrame(f);
      if (typeof layerId !== "string" || !depths.has(layerId)) bad("unknown layer id");
      var s = sample(f);
      if (!s.enabled) return 0;
      var d = depths.get(layerId);
      var dist = Math.abs(d - s.focus);
      if (dist <= s.band) return 0;
      var max = d > s.focus ? s.nearBlur : s.farBlur;
      var t = (dist - s.band) / (1 - s.band);
      return max * (t * t * (3 - 2 * t)) + 0;
    }

    return Object.freeze({ frames: frames, sample: sample, radius: radius });
  }

  return Object.freeze({ compile: compile });
});