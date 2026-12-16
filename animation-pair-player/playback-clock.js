(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PairPlaybackClock = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };
  var FPS_OK = [24, 25, 30], SPEED_OK = [0.25, 0.5, 1, 1.5, 2];
  var KEYS = ["first", "last", "fps", "speed", "loop"];

  function exact(o, ks) {
    return o && Object.getPrototypeOf(o)===Object.prototype && Reflect.ownKeys(o).length===ks.length && ks.every(function(k){var d=Object.getOwnPropertyDescriptor(o,k);return d&&d.enumerable&&Object.prototype.hasOwnProperty.call(d,"value");});
  }
  function nowOk(v, last) {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1e12) throw new Error("nowMs must be finite 0..1e12");
    if (v < last) throw new Error("retrograde timestamp rejected");
    return v;
  }

  function create(cfg) {
    if (!exact(cfg, KEYS)) throw new Error("config exact keys first,last,fps,speed,loop");
    var first = cfg.first, last = cfg.last, fps = cfg.fps, speed = cfg.speed, loop = cfg.loop;
    if (!isInt(first) || !isInt(last) || first < 0 || last > 479 || first >= last) throw new Error("first/last ints 0..479, first<last");
    if (FPS_OK.indexOf(fps) < 0) throw new Error("fps must be 24/25/30");
    if (SPEED_OK.indexOf(speed) < 0) throw new Error("speed must be 0.25/0.5/1/1.5/2");
    if (typeof loop !== "boolean") throw new Error("loop must be boolean");
    var count = last - first + 1;
    var anchor = 0, offset = 0, playing = false, ended = false, lastNow = 0;

    function rawAt(now) { return playing ? offset+Math.floor((now-anchor)*fps*speed/1000) : offset; }
    function displayAt(now) { // {frame, ended} without mutating
      var r = rawAt(now);
      if (!loop && r >= count) return { frame: last, ended: true };
      if (loop) return { frame: first + (((r % count) + count) % count), ended: false };
      return { frame: first + r, ended: false };
    }

    function sync(now){var d=displayAt(now);if(playing&&!loop&&d.ended){ended=true;playing=false;offset=count-1;anchor=now;}return d;}
    return Object.freeze({
      play: function (nowMs, index) {
        var now = nowOk(nowMs, lastNow); sync(now); lastNow = now;
        if (ended && index === undefined) throw new Error("play at ended requires explicit frame index");
        if (index !== undefined) {
          if (!isInt(index) || index < first || index > last) throw new Error("index out of first..last");
          offset = index - first;
        } else {
          var d = displayAt(now); offset = d.frame - first; // resume from current display
        }
        anchor = now; playing = true; ended = false;
        return this.sample(now);
      },
      sample: function (nowMs) {
        var now = nowOk(nowMs, lastNow); lastNow = now;
        var d = sync(now);
        return { frame: d.frame, playing: playing, ended: ended, elapsedFrames: ended?count:rawAt(now) };
      },
      pause: function (nowMs) {
        var now = nowOk(nowMs, lastNow); lastNow = now;
        var d = sync(now); // freeze displayed frame and preserve actual end
        offset = d.frame - first; anchor = now; playing = false;
        return this.sample(now);
      },
      seek: function (index, nowMs) {
        if (!isInt(index) || index < first || index > last) throw new Error("seek index out of first..last");
        var now = nowOk(nowMs, lastNow); lastNow = now;
        sync(now); offset = index - first; anchor = now; ended = false; // preserves actual playing, clears ended
        return this.sample(now);
      },
      setOptions: function (opts, nowMs) {
        if (!exact(opts, ["speed", "loop"])) throw new Error("setOptions exact keys speed,loop");
        if (SPEED_OK.indexOf(opts.speed) < 0) throw new Error("speed must be 0.25/0.5/1/1.5/2");
        if (typeof opts.loop !== "boolean") throw new Error("loop must be boolean");
        var now = nowOk(nowMs, lastNow); lastNow = now;
        var d = sync(now); // freeze current displayed frame, no skip
        offset = d.frame - first; anchor = now;
        speed = opts.speed; loop = opts.loop; // preserve ended until explicit seek/play/reset
        return this.sample(now);
      },
      reset: function (nowMs) {
        var now = nowOk(nowMs, lastNow); lastNow = now;
        anchor = now; offset = 0; playing = false; ended = false;
        return this.sample(now);
      }
    });
  }

  return { create: create };
});