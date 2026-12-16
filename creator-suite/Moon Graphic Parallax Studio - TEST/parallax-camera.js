(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else if (typeof define === "function" && define.amd) define([], factory);
  else root.ParallaxCamera = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DEG = Math.PI / 180;
  var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  var EASES = ["linear", "smoothstep", "hold"];
  var MODES = ["neutral", "hold"];

  function fail(msg) { throw new TypeError("ParallaxCamera: " + msg); }
  function isNum(v) { return typeof v === "number" && Number.isFinite(v); }
  function isInt(v) { return typeof v === "number" && Number.isInteger(v); }
  function inRange(v, lo, hi) { return isNum(v) && v >= lo && v <= hi; }

  function exact(obj, fields, name) {
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) fail(name + " must be a plain object");
    var proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) fail(name + " must be a plain object");
    var keys = Reflect.ownKeys(obj);
    if (keys.length !== fields.length) fail(name + " must have exactly fields: " + fields.join(","));
    for (var i = 0; i < fields.length; i++) {
      var d = Object.getOwnPropertyDescriptor(obj, fields[i]);
      if (!d || !("value" in d) || !d.enumerable) fail(name + " missing own data field " + fields[i]);
    }
  }

  function denseArray(arr, min, max, name) {
    if (!Array.isArray(arr) || Object.getPrototypeOf(arr)!==Array.prototype) fail(name + " must be a plain array");
    if (arr.length < min || arr.length > max) fail(name + " length must be " + min + ".." + max);
    var keys = Reflect.ownKeys(arr);
    if (keys.length !== arr.length + 1) fail(name + " must be dense with no extra properties");
    for (var i = 0; i < arr.length; i++) {
      var d = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!d || !("value" in d) || !d.enumerable) fail(name + "[" + i + "] must be an own data element");
    }
  }

  function wrapRotation(r) {
    if (r > 360) return r - 360;
    if (r < -360) return r + 360;
    return r;
  }

  function ease(kind, t) {
    if (kind === "linear") return t;
    return t * t * (3 - 2 * t);
  }

  function compile(spec) {
    exact(spec, ["width", "height", "frames", "layers", "keys", "pivot", "before", "after"], "spec");
    var width = spec.width, height = spec.height, frames = spec.frames;
    if (!isInt(width) || width < 320 || width > 1920) fail("width must be integer 320..1920");
    if (!isInt(height) || height < 320 || height > 1920) fail("height must be integer 320..1920");
    if (!isInt(frames) || frames < 2 || frames > 240) fail("frames must be integer 2..240");
    if (MODES.indexOf(spec.before) < 0) fail("before must be neutral|hold");
    if (MODES.indexOf(spec.after) < 0) fail("after must be neutral|hold");

    exact(spec.pivot, ["x", "y"], "pivot");
    if (!inRange(spec.pivot.x, 0, width) || !inRange(spec.pivot.y, 0, height)) fail("pivot must be within canvas");
    var pivot = Object.freeze({ x: spec.pivot.x, y: spec.pivot.y });

    denseArray(spec.layers, 1, 32, "layers");
    var depths = new Map();
    spec.layers.forEach(function (l, i) {
      exact(l, ["id", "depth"], "layers[" + i + "]");
      if (typeof l.id !== "string" || !ID_RE.test(l.id)) fail("layers[" + i + "].id invalid");
      if (depths.has(l.id)) fail("duplicate layer id " + l.id);
      if (!inRange(l.depth, 0, 1)) fail("layers[" + i + "].depth must be finite 0..1");
      depths.set(l.id, l.depth);
    });

    denseArray(spec.keys, 1, 64, "keys");
    var keys = spec.keys.map(function (k, i) {
      var n = "keys[" + i + "]";
      exact(k, ["frame", "panX", "panY", "zoom", "roll", "ease"], n);
      if (!isInt(k.frame) || k.frame < 0 || k.frame > frames - 1) fail(n + ".frame must be integer 0..frames-1");
      if (!inRange(k.panX, -width / 2, width / 2)) fail(n + ".panX out of range");
      if (!inRange(k.panY, -height / 2, height / 2)) fail(n + ".panY out of range");
      if (!inRange(k.zoom, 0.75, 1.5)) fail(n + ".zoom must be 0.75..1.5");
      if (!inRange(k.roll, -30, 30)) fail(n + ".roll must be -30..30");
      if (EASES.indexOf(k.ease) < 0) fail(n + ".ease invalid");
      return Object.freeze({ frame: k.frame, panX: k.panX, panY: k.panY, zoom: k.zoom, roll: k.roll, ease: k.ease });
    });
    for (var i = 1; i < keys.length; i++) {
      if (keys[i].frame <= keys[i - 1].frame) fail("key frames must be strictly ascending");
    }
    if (keys[keys.length - 1].ease !== "hold") fail("final key ease must be hold");
    Object.freeze(keys);

    var before = spec.before, after = spec.after;

    function cam(k) { return { panX: k.panX + 0, panY: k.panY + 0, zoom: k.zoom, roll: k.roll + 0 }; }
    function neutral() { return { panX: 0, panY: 0, zoom: 1, roll: 0 }; }

    function checkFrame(f) {
      if (!isInt(f) || !inRange(f, 0, frames - 1)) fail("frame must be an integer within 0.." + (frames - 1));
    }

    function sample(f) {
      checkFrame(f);
      var first = keys[0], last = keys[keys.length - 1];
      if (f < first.frame) return before === "hold" ? cam(first) : neutral();
      if (f > last.frame) return after === "hold" ? cam(last) : neutral();
      if (f === last.frame) return cam(last);
      var lo = 0;
      for (var j = 0; j < keys.length - 1; j++) {
        if (keys[j].frame <= f) lo = j; else break;
      }
      var a = keys[lo], b = keys[lo + 1];
      if (a.ease === "hold" || f === a.frame) return cam(a);
      var t = ease(a.ease, (f - a.frame) / (b.frame - a.frame));
      return {
        panX: a.panX + (b.panX - a.panX) * t + 0,
        panY: a.panY + (b.panY - a.panY) * t + 0,
        zoom: a.zoom + (b.zoom - a.zoom) * t,
        roll: a.roll + (b.roll - a.roll) * t + 0
      };
    }

    function transform(f, layerId, g) {
      checkFrame(f);
      if (typeof layerId !== "string" || !depths.has(layerId)) fail("unknown layer id");
      exact(g, ["x", "y", "size", "rotation"], "geometry");
      if (!inRange(g.x, 0, width) || !inRange(g.y, 0, height)) fail("geometry x/y must be within canvas");
      if (!isNum(g.size) || g.size <= 0 || g.size > Math.max(width, height)) fail("geometry size must be >0 and <=max(width,height)");
      if (!inRange(g.rotation, -360, 360)) fail("geometry rotation must be -360..360");

      var d = depths.get(layerId);
      var c = sample(f);
      var isNeutral = c.panX === 0 && c.panY === 0 && c.zoom === 1 && c.roll === 0;
      if (d === 0 || isNeutral) return { x: g.x, y: g.y, size: g.size, rotation: g.rotation };

      var ang = -d * c.roll * DEG;
      var cs = Math.cos(ang), sn = Math.sin(ang);
      var s = 1 + d * (c.zoom - 1);
      var dx = g.x - pivot.x, dy = g.y - pivot.y;
      return {
        x: pivot.x + s * (cs * dx - sn * dy) - d * c.panX,
        y: pivot.y + s * (sn * dx + cs * dy) - d * c.panY,
        size: g.size * s,
        rotation: wrapRotation(g.rotation - d * c.roll)
      };
    }

    return Object.freeze({
      width: width,
      height: height,
      frames: frames,
      sample: sample,
      transform: transform
    });
  }

  return Object.freeze({ compile: compile });
});