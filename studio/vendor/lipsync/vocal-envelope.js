(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else if (typeof define === "function" && define.amd) define([], factory);
  else root.VocalEnvelope = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /*
   * Energy measurement only: not speech, singing, phoneme, lyric or beat recognition.
   * normalized is percentile clipping of per-frame RMS (p10..p90) for relative dynamics.
   * The audio itself is never normalized, resampled, padded or modified.
   * Percentile indices use integer arithmetic: floor((n-1)/10) and floor((n-1)*9/10),
   * which equal floor((n-1)*0.1) and floor((n-1)*0.9) without float rounding risk.
   * All values are unrounded doubles; callers round only for display.
   */
  var MAX_SAMPLES = 1440000;

  function bad(msg) { throw new TypeError("VocalEnvelope: " + msg); }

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

  function isInt(v, lo, hi) { return typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi; }

  function measure(input) {
    exact(input, ["samples", "sampleRate", "fps", "totalFrames"], "input");
    var samples = input.samples, sr = input.sampleRate, fps = input.fps, total = input.totalFrames;
    if (!isInt(sr, 8000, 48000)) bad("sampleRate must be integer 8000..48000");
    if (fps !== 24 && fps !== 25 && fps !== 30) bad("fps must be exactly 24, 25 or 30");
    if (!isInt(total, 2, 720)) bad("totalFrames must be integer 2..720");
    if (!(samples instanceof Int16Array) || Object.getPrototypeOf(samples) !== Int16Array.prototype) bad("samples must be a plain Int16Array");
    if (!(samples.buffer instanceof ArrayBuffer)) bad("samples must not be backed by a SharedArrayBuffer");
    var totalSamples = Math.floor(total * sr / fps);
    if (totalSamples > MAX_SAMPLES) bad("duration exceeds " + MAX_SAMPLES + " samples");
    if (samples.length !== totalSamples) {
      bad("samples.length must equal floor(totalFrames*sampleRate/fps) = " + totalSamples + ", got " + samples.length);
    }

    var rows = [], rmsList = [];
    for (var f = 0; f < total; f++) {
      var start = Math.floor(f * sr / fps);
      var end = Math.floor((f + 1) * sr / fps);
      var n = end - start;
      var sumSq = 0, peakInt = 0, zeros = 0;
      for (var i = start; i < end; i++) {
        var s = samples[i];
        sumSq += s * s;
        var a = s < 0 ? -s : s;
        if (a > peakInt) peakInt = a;
        if (s === 0) zeros++;
      }
      var rms = Math.sqrt(sumSq / n) / 32768;
      rmsList.push(rms);
      rows.push({
        frame: f,
        startSample: start,
        endSample: end,
        sampleCount: n,
        rms: rms,
        peak: peakInt / 32768,
        zeroSamples: zeros,
        normalized: null
      });
    }

    var sorted = rmsList.slice().sort(function (x, y) { return x - y; });
    var cnt = sorted.length;
    var low = sorted[Math.floor((cnt - 1) / 10)];
    var high = sorted[Math.floor(((cnt - 1) * 9) / 10)];
    var span = high - low;
    // Relative variation guard prevents tiny RMS phase/window fluctuations becoming artificial expression.
    var flat = span <= Math.max(1e-4, high * 0.02);
    if (!flat) {
      for (var r = 0; r < rows.length; r++) {
        var v = (rows[r].rms - low) / span;
        rows[r].normalized = Math.max(0, Math.min(1, v));
      }
    }

    return Object.freeze({
      method: "pcm16-frame-rms",
      sampleRate: sr,
      fps: fps,
      totalFrames: total,
      totalSamples: totalSamples,
      lowRms: low,
      highRms: high,
      flat: flat,
      rows: Object.freeze(rows.map(Object.freeze))
    });
  }

  return Object.freeze({ measure: measure });
});
