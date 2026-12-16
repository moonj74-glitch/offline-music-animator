(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else if (typeof define === "function" && define.amd) define([], factory);
  else root.CameraDirections = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var MAX_CHARS = 16384;
  var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
  var NUM_RE = /^-?(0|[1-9][0-9]{0,6})(\.[0-9]{1,3})?$/;
  var INT_RE = /^(0|[1-9][0-9]{0,6})$/;
  var SEC_RE = /^(0|[1-9][0-9]{0,6})(\.[0-9]{1,3})?$/;
  var EASES = ["linear", "smoothstep", "hold"];

  function bad(msg) { throw new TypeError("CameraDirections: " + msg); }

  function exact(obj, fields, name) {
    if (obj === null || typeof obj !== "object" || Array.isArray(obj)) bad(name + " must be a plain object");
    var p = Object.getPrototypeOf(obj);
    if (p !== Object.prototype && p !== null) bad(name + " must be a plain object");
    var keys = Reflect.ownKeys(obj);
    if (keys.length !== fields.length) bad(name + " must have exactly fields: " + fields.join(","));
    fields.forEach(function (f) {
      var d = Object.getOwnPropertyDescriptor(obj, f);
      if (!d || !("value" in d) || !d.enumerable) bad(name + " missing own data field " + f);
    });
  }

  function checkContext(ctx) {
    exact(ctx, ["width", "height", "frames", "fps", "visibleIds"], "context");
    if (!Number.isInteger(ctx.width) || ctx.width < 320 || ctx.width > 1920) bad("context.width must be integer 320..1920");
    if (!Number.isInteger(ctx.height) || ctx.height < 320 || ctx.height > 1920) bad("context.height must be integer 320..1920");
    if (!Number.isInteger(ctx.frames) || ctx.frames < 2 || ctx.frames > 240) bad("context.frames must be integer 2..240");
    if (ctx.fps !== 24 && ctx.fps !== 25 && ctx.fps !== 30) bad("context.fps must be 24, 25 or 30");
    var ids = ctx.visibleIds;
    if (!Array.isArray(ids) || Object.getPrototypeOf(ids)!==Array.prototype || ids.length<1 || ids.length > 128) bad("context.visibleIds must be an array of at most 128");
    if (Reflect.ownKeys(ids).length !== ids.length + 1) bad("context.visibleIds must be dense");
    var seen = new Set();
    for (var i = 0; i < ids.length; i++) {
      var d = Object.getOwnPropertyDescriptor(ids, String(i));
      if (!d || !("value" in d) || !d.enumerable) bad("context.visibleIds[" + i + "] must be an own data element");
      if (typeof d.value !== "string" || !ID_RE.test(d.value)) bad("context.visibleIds[" + i + "] is not a safe ID");
      if (seen.has(d.value)) bad("context.visibleIds has duplicate " + d.value);
      seen.add(d.value);
    }
    return seen;
  }

  function parse(text, context) {
    var visible = checkContext(context);
    var W = context.width, H = context.height, F = context.frames, FPS = context.fps;
    if (typeof text !== "string") bad("text must be a string");
    if (text.length > MAX_CHARS) bad("text exceeds " + MAX_CHARS + " characters");
    if (!/^[\t\n\r\x20-\x7E]*$/.test(text)) bad("text must be ASCII (tab, newline, printable only)");

    var lines = text.split("\n");
    var clauses = [];
    lines.forEach(function (line, li) {
      line = line.replace(/\r$/, "");
      if (line.includes("\r")) bad("line "+(li+1)+": embedded carriage return");
      if (/^[ \t]*$/.test(line)) return;
      line.split(";").forEach(function (piece) {
        var t = piece.trim();
        if (t === "" || /[\r]/.test(t)) bad("line " + (li + 1) + ": empty semicolon clause");
        clauses.push({ line: li + 1, tokens: t.split(/[ \t]+/) });
      });
    });

    var spec = { width: W, height: H, frames: F, layers: [], keys: [], pivot: null, before: null, after: null };
    var header = ["pivot", "before", "after"];
    var usedIds = new Set();
    var cur;

    function err(msg) {
      bad("clause " + (clauses.indexOf(cur) + 1) + " (line " + cur.line + "): " + msg);
    }
    function match(pat, usage) {
      var t = cur.tokens;
      if (t.length !== pat.length) err("expected `" + usage + "`");
      var caps = [];
      for (var i = 0; i < pat.length; i++) {
        if (pat[i] === "$") caps.push(t[i]);
        else if (t[i].toLowerCase() !== pat[i]) err("expected `" + usage + "`, found `" + t[i] + "` at word " + (i + 1));
      }
      return t.slice(); // caller uses full word indices, not only captures
    }
    function num(tok, name, lo, hi) {
      if (!NUM_RE.test(tok)) err(name + " must be a plain decimal (max 3 fractional digits, no exponent/leading zeros/plus)");
      var v = Number(tok) + 0;
      if (v < lo || v > hi) err(name + " must be within " + lo + ".." + hi);
      return v;
    }
    function mode(tok, name) {
      var m = tok.toLowerCase();
      if (m !== "neutral" && m !== "hold") err(name + " must be neutral or hold");
      return m;
    }

    clauses.forEach(function (c, idx) {
      cur = c;
      var kind = c.tokens[0].toLowerCase();
      if (idx < 3) {
        if (kind !== header[idx]) err("expected `" + header[idx] + "` clause here (order: pivot, before, after, layers, keys)");
        if (kind === "pivot") {
          var p = match(["pivot", "x", "$", "y", "$", "px"], "pivot x N y N px");
          spec.pivot = { x: num(p[2], "pivot x", 0, W), y: num(p[4], "pivot y", 0, H) };
        } else if (kind === "before") {
          spec.before = mode(match(["before", "$"], "before neutral|hold")[1], "before");
        } else {
          spec.after = mode(match(["after", "$"], "after neutral|hold")[1], "after");
        }
        return;
      }
      if (kind === "layer") {
        if (spec.keys.length) err("layer clauses must come before key clauses");
        if (spec.layers.length >= 32) err("at most 32 layer clauses");
        var l = match(["layer", "$", "depth", "$"], "layer ID depth D");
        if (!ID_RE.test(l[1])) err("layer ID must be 1..64 of A-Z a-z 0-9 - _");
        if (!visible.has(l[1])) err("layer ID `" + l[1] + "` is not in visibleIds (IDs are case-sensitive)");
        if (usedIds.has(l[1])) err("duplicate layer ID `" + l[1] + "`");
        usedIds.add(l[1]);
        spec.layers.push({ id: l[1], depth: num(l[3], "depth", 0, 1) });
      } else if (kind === "at") {
        if (!spec.layers.length) err("at least one layer clause must precede key clauses");
        if (spec.keys.length >= 64) err("at most 64 key clauses");
        var tail = ["pan", "x", "$", "y", "$", "px", "zoom", "$", "roll", "$", "deg", "ease", "$"];
        var usage = "at frame I|at S seconds pan x N y N px zoom Z roll R deg ease linear|smoothstep|hold";
        var frame, v;
        if (c.tokens.length > 1 && c.tokens[1].toLowerCase() === "frame") {
          v = match(["at", "frame", "$"].concat(tail), usage);
          if (!INT_RE.test(v[2])) err("frame must be a non-negative integer without leading zeros");
          frame = Number(v[2]);
          v = v.slice(3);
        } else {
          v = match(["at", "$", "seconds"].concat(tail), usage);
          if (!SEC_RE.test(v[1])) err("seconds must be a non-negative plain decimal with at most 3 fractional digits");
          var parts = v[1].split(".");
          var milli = Number(parts[0]) * 1000 + Number(((parts[1] || "") + "000").slice(0, 3));
          var scaled = milli * FPS;
          if (scaled % 1000 !== 0) err("seconds " + v[1] + " is not exactly a whole frame at " + FPS + " fps");
          frame = scaled / 1000;
          v = v.slice(3);
        }
        if (frame > F - 1) err("frame " + frame + " exceeds last frame " + (F - 1));
        var prev = spec.keys[spec.keys.length - 1];
        if (prev && frame <= prev.frame) err("key frames must be strictly ascending (previous was " + prev.frame + ")");
        var ease = v[12].toLowerCase();
        if (EASES.indexOf(ease) < 0) err("ease must be linear, smoothstep or hold");
        spec.keys.push({
          frame: frame,
          panX: num(v[2], "pan x", -W / 2, W / 2),
          panY: num(v[4], "pan y", -H / 2, H / 2),
          zoom: num(v[7], "zoom", 0.75, 1.5),
          roll: num(v[9], "roll", -30, 30),
          ease: ease
        });
      } else {
        err("unknown clause `" + c.tokens[0] + "`; expected layer or at");
      }
    });

    if (clauses.length < 3) bad("missing pivot, before and after clauses");
    if (!spec.layers.length) bad("at least one layer clause is required");
    if (!spec.keys.length) bad("at least one key clause is required");
    if (spec.keys[spec.keys.length - 1].ease !== "hold") bad("final key ease must be hold");
    return spec;
  }

  return Object.freeze({ parse: parse });
});