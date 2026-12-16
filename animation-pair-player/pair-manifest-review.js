(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else if (typeof define === "function" && define.amd) define([], factory);
  else root.PairManifestReview = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MAX_FILE_BYTES = 12_000_000;
  var MAX_TOTAL_BYTES = 180_000_000;
  var HEX64 = /^[0-9a-f]{64}$/;

  function bad(msg) { throw new TypeError("PairManifestReview: " + msg); }
  function isInt(v, lo, hi) { return typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi; }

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

  function dense(arr, len, name) {
    if (!Array.isArray(arr) || Object.getPrototypeOf(arr) !== Array.prototype) bad(name + " must be a plain array");
    if (arr.length !== len) bad(name + " must have length " + len);
    if (Reflect.ownKeys(arr).length !== len + 1) bad(name + " must be dense with no extra properties");
    for (var i = 0; i < len; i++) {
      var d = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!d || !("value" in d) || !d.enumerable) bad(name + "[" + i + "] must be an own enumerable data element");
    }
  }

  function pad6(n) { return String(n).padStart(6, "0"); }

  function descriptor(d, dir, frame, name, acc) {
    exact(d, ["file", "bytes", "pngSHA256", "rawBgrSHA256"], name);
    var expected = dir + "/frame-" + pad6(frame) + ".png";
    if (d.file !== expected) bad(name + ".file must be exactly " + expected);
    if (!isInt(d.bytes, 1, MAX_FILE_BYTES)) bad(name + ".bytes must be integer 1.." + MAX_FILE_BYTES);
    acc.total += d.bytes;
    if (acc.total > MAX_TOTAL_BYTES) bad("cumulative bytes exceed " + MAX_TOTAL_BYTES + " at " + name);
    if (typeof d.pngSHA256 !== "string" || !HEX64.test(d.pngSHA256)) bad(name + ".pngSHA256 must be 64 lowercase hex");
    if (typeof d.rawBgrSHA256 !== "string" || !HEX64.test(d.rawBgrSHA256)) bad(name + ".rawBgrSHA256 must be 64 lowercase hex");
    return Object.freeze({ file: d.file, bytes: d.bytes, pngSHA256: d.pngSHA256, rawBgrSHA256: d.rawBgrSHA256 });
  }

  function validate(m) {
    exact(m, ["width", "height", "fps", "first", "last", "files"], "manifest");
    var W = m.width, H = m.height;
    if (!isInt(W, 1, 1920)) bad("width must be integer 1..1920");
    if (!isInt(H, 1, 1920)) bad("height must be integer 1..1920");
    if (W * H > 1000000) bad("width*height must be <= 1000000");
    if (m.fps !== 24 && m.fps !== 25 && m.fps !== 30) bad("fps must be 24, 25 or 30");
    if (!isInt(m.first, 0, 479)) bad("first must be integer 0..479");
    if (!isInt(m.last, 0, 479)) bad("last must be integer 0..479");
    if (!(m.first < m.last)) bad("first must be < last");
    var count = m.last - m.first + 1;
    if (count > 240) bad("range count must be <= 240");
    dense(m.files, count, "files");

    var acc = { total: 0 };
    var changed = [], unchanged = [], selectedIdentical = [], rows = [];

    for (var i = 0; i < count; i++) {
      var frame = m.first + i, n = "files[" + i + "]", r = m.files[i];
      exact(r, ["frame", "files", "expectedPoseChange", "changedPixels", "bbox", "maxAbsDiff"], n);
      if (!isInt(r.frame, 0, 479) || r.frame !== frame) bad(n + ".frame must be exactly " + frame);
      exact(r.files, ["original", "candidate"], n + ".files");
      var orig = descriptor(r.files.original, "original", frame, n + ".files.original", acc);
      var cand = descriptor(r.files.candidate, "candidate", frame, n + ".files.candidate", acc);
      if (typeof r.expectedPoseChange !== "boolean") bad(n + ".expectedPoseChange must be boolean");
      if (!isInt(r.changedPixels, 0, W * H)) bad(n + ".changedPixels must be integer 0.." + (W * H));

      var bbox = null;
      if (r.changedPixels === 0) {
        if (r.bbox !== null) bad(n + ".bbox must be null when changedPixels is 0");
        if (r.maxAbsDiff !== 0) bad(n + ".maxAbsDiff must be 0 when changedPixels is 0");
        if (orig.rawBgrSHA256 !== cand.rawBgrSHA256) bad(n + " has zero changed pixels but raw BGR hashes differ");
        unchanged.push(frame);
        if (r.expectedPoseChange) selectedIdentical.push(frame);
      } else {
        if (!r.expectedPoseChange) bad(n + " is unselected but has changed pixels");
        if (orig.rawBgrSHA256 === cand.rawBgrSHA256) bad(n + " has changed pixels but identical raw BGR hashes");
        dense(r.bbox, 4, n + ".bbox");
        var b = r.bbox;
        if (!isInt(b[0], 0, W - 1) || !isInt(b[1], 0, H - 1) ||
            !isInt(b[2], 1, W) || !isInt(b[3], 1, H) || b[2] <= b[0] || b[3] <= b[1]) {
          bad(n + ".bbox must be integer [x0,y0,x1Exclusive,y1Exclusive] within " + W + "x" + H + " with positive area");
        }
        if ((b[2] - b[0]) * (b[3] - b[1]) < r.changedPixels) bad(n + ".bbox area is smaller than changedPixels");
        if (!isInt(r.maxAbsDiff, 1, 255)) bad(n + ".maxAbsDiff must be integer 1..255 when pixels changed");
        bbox = Object.freeze([b[0], b[1], b[2], b[3]]);
        changed.push(frame);
      }

      rows.push(Object.freeze({
        frame: frame,
        files: Object.freeze({ original: orig, candidate: cand }),
        expectedPoseChange: r.expectedPoseChange,
        changedPixels: r.changedPixels,
        bbox: bbox,
        maxAbsDiff: r.maxAbsDiff
      }));
    }

    return Object.freeze({
      width: W,
      height: H,
      fps: m.fps,
      first: m.first,
      last: m.last,
      count: count,
      totalBytes: acc.total,
      changedFrames: Object.freeze(changed),
      unchangedFrames: Object.freeze(unchanged),
      selectedButIdentical: Object.freeze(selectedIdentical),
      files: Object.freeze(rows)
    });
  }

  return Object.freeze({ validate: validate });
});