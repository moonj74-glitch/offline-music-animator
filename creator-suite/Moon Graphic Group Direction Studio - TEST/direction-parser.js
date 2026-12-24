/* Vibe original subscription response, locally corrected regex escapes and hardened strict input validation. Raw response preserved separately. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GroupDirection = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var NUM = "-?(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,3})?";      // no exponent, <=3 frac digits, no leading zeros
  var UNUM = "(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,3})?";        // nonnegative
  var MOVE = "move\\s+x\\s+(" + NUM + ")\\s+y\\s+(" + NUM + ")\\s+px\\s+scale\\s+(" + NUM + ")\\s+rotate\\s+(" + NUM + ")\\s+deg\\s+ease\\s+(linear|smooth|hold)";
  var RE_PIVOT_PLACED = /^pivot\s+placed$/i;
  var RE_PIVOT_XY = new RegExp("^pivot\\s+x\\s+(" + NUM + ")\\s+y\\s+(" + NUM + ")\\s+px$", "i");
  var RE_BEFORE = /^before\s+(hold|neutral)$/i;
  var RE_AFTER = /^after\s+(hold|neutral)$/i;
  var RE_KEY_FRAME = new RegExp("^at\\s+frame\\s+((?:0|[1-9][0-9]*))\\s+" + MOVE + "$", "i");
  var RE_KEY_SEC = new RegExp("^at\\s+(" + UNUM + ")\\s+seconds\\s+" + MOVE + "$", "i");
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };

  function fail(clauseNo, msg) { throw new Error("clause " + clauseNo + ": " + msg); }
  function num(s) { return parseFloat(s); }

  function secondsToFrame(secStr, fps, clauseNo) { // exact rational arithmetic, no rounding
    var dot = secStr.indexOf(".");
    var frac = dot < 0 ? "" : secStr.slice(dot + 1);
    var k = frac.length;
    var numBI = BigInt(secStr.replace(".", "")) * BigInt(fps);
    var den = BigInt(10) ** BigInt(k);
    if (numBI % den !== 0n) fail(clauseNo, "seconds " + secStr + " is not an exact integer frame at " + fps + " fps");
    return Number(numBI / den);
  }

  function parse(text, ctx) {
    if (typeof text !== "string") throw new Error("text must be a string");
    if (text.length > 12000) throw new Error("input over 12KB");
    if (/[^\x09\x0A\x0D\x20-\x7E]/.test(text) || /\r(?!\n)/.test(text)) throw new Error("use ASCII text, tabs and LF/CRLF only");
    var exact = function(o, keys){return o && Object.getPrototypeOf(o)===Object.prototype && Reflect.ownKeys(o).length===keys.length && keys.every(function(k){var d=Object.getOwnPropertyDescriptor(o,k);return d&&d.enumerable&&Object.prototype.hasOwnProperty.call(d,"value");});};
    if(!exact(ctx,["width","height","fps","frames","placedPivot"]) || !exact(ctx.placedPivot,["x","y"])) throw new Error("context: exact canvas/timeline/pivot keys required");
    if (!ctx || !isInt(ctx.width) || !isInt(ctx.height) || ctx.width < 320 || ctx.height < 320 ||
        ctx.width > 1920 || ctx.height > 1920) throw new Error("context: width/height must be ints 320..1920");
    if ([24, 25, 30].indexOf(ctx.fps) < 0) throw new Error("context: fps must be 24/25/30");
    if (!isInt(ctx.frames) || ctx.frames < 2 || ctx.frames > 240) throw new Error("context: frames must be int 2..240");
    var pp = ctx.placedPivot;
    if (!pp || !Number.isFinite(pp.x) || !Number.isFinite(pp.y) || pp.x < 0 || pp.x > ctx.width || pp.y < 0 || pp.y > ctx.height)
      throw new Error("context: placedPivot must be finite within canvas bounds");

    var clauses = [], clauseNo = 0;
    text.replace(/\r\n/g, "\n").split("\n").forEach(function (line) {
      if (!line.trim()) return; // blank lines allowed
      line.split(";").forEach(function (c) {
        if (!c.trim()) fail(++clauseNo, "malformed blank semicolon clause");
        clauses.push({ no: ++clauseNo, text: c.trim() });
      });
    });
    if (!clauses.length) throw new Error("missing all clauses");

    var pivot = null, before = null, after = null, keys = [], seenFrame = {};
    clauses.forEach(function (cl) {
      var m;
      if (!pivot) {
        if (RE_PIVOT_PLACED.test(cl.text)) { pivot = { x: pp.x, y: pp.y }; return; }
        m = cl.text.match(RE_PIVOT_XY);
        if (m) {
          var x = num(m[1]), y = num(m[2]);
          if (x < 0 || x > ctx.width || y < 0 || y > ctx.height) fail(cl.no, "pivot outside image bounds");
          pivot = { x: x, y: y }; return;
        }
        fail(cl.no, "first clause must be 'pivot placed' or 'pivot x N y N px'");
      }
      if (!before) {
        m = cl.text.match(RE_BEFORE);
        if (m) { before = m[1].toLowerCase(); return; }
        fail(cl.no, "expected 'before hold|neutral'");
      }
      if (!after) {
        m = cl.text.match(RE_AFTER);
        if (m) { after = m[1].toLowerCase(); return; }
        fail(cl.no, "expected 'after hold|neutral'");
      }
      m = cl.text.match(RE_KEY_FRAME) || cl.text.match(RE_KEY_SEC);
      if (!m) fail(cl.no, "expected key: 'at frame I move ...' or 'at N seconds move ...'");
      var frame = cl.text.match(RE_KEY_FRAME) ? parseInt(m[1], 10) : secondsToFrame(m[1], ctx.fps, cl.no);
      var dx = num(m[2]), dy = num(m[3]), sc = num(m[4]), rot = num(m[5]), ease = m[6].toLowerCase();
      if (!Number.isSafeInteger(frame) || frame < 0 || frame > ctx.frames - 1) fail(cl.no, "frame " + frame + " outside 0.." + (ctx.frames - 1));
      if (seenFrame[frame]) fail(cl.no, "duplicate frame " + frame);
      if (keys.length && frame <= keys[keys.length - 1].frame) fail(cl.no, "frames must be ascending unique");
      if (Math.abs(dx) > ctx.width) fail(cl.no, "dx out of +/-width");
      if (Math.abs(dy) > ctx.height) fail(cl.no, "dy out of +/-height");
      if (sc < 0.25 || sc > 3) fail(cl.no, "scale out of 0.25..3");
      if (Math.abs(rot) > 360) fail(cl.no, "rotation out of +/-360");
      seenFrame[frame] = 1;
      keys.push({ frame: frame, dx: dx, dy: dy, scale: sc, rotation: rot, ease: ease });
    });
    if (!pivot) throw new Error("missing pivot clause");
    if (!before) throw new Error("missing before clause");
    if (!after) throw new Error("missing after clause");
    if (!keys.length || keys.length > 64) throw new Error("need 1..64 keys");
    if (keys[keys.length - 1].ease !== "hold") throw new Error("final key ease must be hold");
    return { pivot: pivot, before: before, after: after, keys: keys };
  }

  return { parse: parse };
});