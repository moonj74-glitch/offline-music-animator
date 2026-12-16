(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FocusDirections = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var POSINT = "(?:0|[1-9][0-9]*)";
  var DEC = "(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,3})?";
  var ID = "[A-Za-z0-9_-]{1,64}";
  var RE_BEFORE = /^before\s+(off|hold)$/i;
  var RE_AFTER = /^after\s+(off|hold)$/i;
  var RE_LAYER = new RegExp("^layer\\s+(" + ID + ")\\s+depth\\s+(" + DEC + ")$", "i");
  var KEYTAIL = "focus\\s+(" + DEC + ")\\s+band\\s+(" + DEC + ")\\s+near\\s+blur\\s+(" + DEC + ")\\s+px\\s+far\\s+blur\\s+(" + DEC + ")\\s+px\\s+ease\\s+(linear|smoothstep|hold)";
  var RE_KEY_F = new RegExp("^at\\s+frame\\s+(" + POSINT + ")\\s+" + KEYTAIL + "$", "i");
  var RE_KEY_S = new RegExp("^at\\s+(" + DEC + ")\\s+seconds\\s+" + KEYTAIL + "$", "i");
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };
  function fail(no, msg) { throw new Error("clause " + no + ": " + msg); }
  function secToFrame(str, fps, no) {
    var dot = str.indexOf(".");
    var frac = dot < 0 ? "" : str.slice(dot + 1);
    var num = BigInt(str.replace(".", "")) * BigInt(fps), den = 10n ** BigInt(frac.length);
    if (num % den !== 0n) fail(no, "seconds " + str + " not an exact integer frame at " + fps + " fps");
    return Number(num / den);
  }

  var own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k),exact=(o,ks)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===ks.length&&ks.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return d&&d.enumerable&&own(d,"value")});
  var dense=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(a,String(i));return d&&d.enumerable&&own(d,"value")}).every(Boolean);
  function parse(text, ctx) {
    if (typeof text !== "string") throw new Error("text must be string");
    if (text.length > 12000) throw new Error("input over 12KB");
    if (!/^[\x20-\x7E\t\r\n]*$/.test(text)) throw new Error("strict ASCII only");
    text = text.replace(/\r\n/g, "\n");
    if (text.indexOf("\r") >= 0) throw new Error("embedded CR not allowed (CRLF ok)");
    if (!exact(ctx,["frames","fps","visibleIds"])) throw new Error("bad context");
    var ck = Object.keys(ctx);
    if (ck.length !== 3 || !["frames", "fps", "visibleIds"].every(function (k) { return k in ctx; })) throw new Error("context keys frames,fps,visibleIds");
    var frames = ctx.frames, fps = ctx.fps, ids = ctx.visibleIds;
    if (!isInt(frames) || frames < 2 || frames > 240) throw new Error("context.frames 2..240");
    if ([24, 25, 30].indexOf(fps) < 0) throw new Error("context.fps 24/25/30");
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 128 || !dense(ids) || new Set(ids).size !== ids.length ||
        ids.some(function (s) { return typeof s !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(s); }))
      throw new Error("context.visibleIds 1..128 dense unique safe IDs");

    var clauses = [], no = 0;
    text.split("\n").forEach(function (line) {
      if (!line.trim()) return;
      line.split(";").forEach(function (c) {
        if (!c.trim()) fail(++no, "empty semicolon clause");
        clauses.push({ no: ++no, text: c.trim() });
      });
    });
    if (!clauses.length) throw new Error("no clauses");
    var i = 0, m;
    m = clauses[i] && clauses[i].text.match(RE_BEFORE);
    if (!m) fail(clauses[i] ? clauses[i].no : 0, "first clause must be 'before off|hold'");
    var before = m[1].toLowerCase(); i++;
    m = clauses[i] && clauses[i].text.match(RE_AFTER);
    if (!m) fail(clauses[i] ? clauses[i].no : i + 1, "second clause must be 'after off|hold'");
    var after = m[1].toLowerCase(); i++;
    var layers = [], seenL = Object.create(null);
    while (i < clauses.length && /^[A-Za-z]/.test(clauses[i].text) && /^layer\s+/i.test(clauses[i].text)) {
      m = clauses[i].text.match(RE_LAYER);
      if (!m) fail(clauses[i].no, "expected 'layer ID depth D'");
      if (ids.indexOf(m[1]) < 0) fail(clauses[i].no, "layer ID not in context.visibleIds (exact case): " + m[1]);
      if (seenL[m[1]]) fail(clauses[i].no, "duplicate layer " + m[1]);
      var d = parseFloat(m[2]);
      if (d < 0 || d > 1) fail(clauses[i].no, "depth out of 0..1");
      seenL[m[1]] = 1; layers.push({ id: m[1], depth: d }); i++;
    }
    if (!layers.length || layers.length > 8) throw new Error("need 1..8 layer clauses");
    var keys = [], seenF = Object.create(null);
    for (; i < clauses.length; i++) {
      var cl = clauses[i], mf = cl.text.match(RE_KEY_F), ms = cl.text.match(RE_KEY_S), mm = mf || ms;
      if (!mm) fail(cl.no, "expected 'at frame I ...' or 'at S seconds ...' key clause");
      var frame = mf ? parseInt(mm[1], 10) : secToFrame(mm[1], fps, cl.no);
      var F = parseFloat(mm[2]), B = parseFloat(mm[3]), N = parseFloat(mm[4]), R = parseFloat(mm[5]), ease = mm[6].toLowerCase();
      if (!isInt(frame) || frame < 0 || frame > frames - 1) fail(cl.no, "frame outside 0.." + (frames - 1));
      if (seenF[frame]) fail(cl.no, "duplicate frame " + frame);
      if (keys.length && frame <= keys[keys.length - 1].frame) fail(cl.no, "frames must be ascending unique");
      if (F < 0 || F > 1) fail(cl.no, "focus out of 0..1");
      if (B < 0 || B > 0.5) fail(cl.no, "band out of 0..0.5");
      if (N > 12 || R > 12) fail(cl.no, "blur out of 0..12");
      seenF[frame] = 1;
      keys.push({ frame: frame, focus: F, band: B, nearBlur: N, farBlur: R, ease: ease });
    }
    if (!keys.length || keys.length > 64) throw new Error("need 1..64 key clauses");
    if (keys[keys.length - 1].ease !== "hold") throw new Error("last key ease must be hold");
    return { frames: frames, layers: layers, keys: keys, before: before, after: after };
  }

  return { parse: parse };
});