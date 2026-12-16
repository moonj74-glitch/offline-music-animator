(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WindowDirections = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var POSINT = "(?:0|[1-9][0-9]*)";                       // no leading zeros
  var DEC = "(?:0|[1-9][0-9]*)(?:\\.[0-9]{1,3})?";        // plain ASCII decimal, <=3 frac digits
  var WORD = "[A-Za-z][A-Za-z0-9]*";
  var RE = new RegExp("^at\\s+frame\\s+(" + POSINT + ")\\s+smooth\\s+(" + WORD + ")\\s+into\\s+(" + WORD +
    ")\\s+with\\s+(" + POSINT + ")\\s+frames\\s+before\\s+and\\s+(" + POSINT + ")\\s+frames\\s+after\\s+strength\\s+(" +
    DEC + ")\\s+curve\\s+(linear|smoothstep|smootherstep)\\s+channels\\s+([A-Za-z0-9_]+(?:\\+[A-Za-z0-9_]+)*)$", "i");
  var NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };

  function fail(no, msg) { throw new Error("clause " + no + ": " + msg); }

  var own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  var exact=(o,ks)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===ks.length&&ks.every(k=>{var d=Object.getOwnPropertyDescriptor(o,k);return d&&d.enumerable&&own(d,"value");});
  var dense=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>{var d=Object.getOwnPropertyDescriptor(a,String(i));return d&&d.enumerable&&own(d,"value")}).every(Boolean);
  function parse(text, ctx) {
    if (typeof text !== "string") throw new Error("text must be a string");
    if (text.length > 4096) throw new Error("input over 4KB");
    if (!/^[\x20-\x7E\t\r\n]*$/.test(text)) throw new Error("strict ASCII only");
    if (!exact(ctx,["frames","joints","transitions"])) throw new Error("bad context");
    var ck = Object.keys(ctx);
    if (ck.length !== 3 || !["frames", "joints", "transitions"].every(function (k) { return k in ctx; })) throw new Error("context keys frames,joints,transitions");
    var frames = ctx.frames;
    if (!isInt(frames) || frames < 2 || frames > 480) throw new Error("context.frames 2..480");
    var joints = ctx.joints;
    if (!Array.isArray(joints) || joints.length < 1 || joints.length > 16 || !dense(joints) || new Set(joints).size !== joints.length ||
        joints.some(function (j) { return typeof j !== "string" || !NAME.test(j) || j.toLowerCase() === "x" || j.toLowerCase() === "y" ||
          ["prototype","constructor","__proto__"].includes(j.toLowerCase()); }))
      throw new Error("context.joints 1..16 unique safe names");
    if(new Set(joints.map(j=>j.toLowerCase())).size!==joints.length)throw new Error("context has ambiguous case-folded joint names");
    var transitions = ctx.transitions;
    if (!Array.isArray(transitions) || transitions.length > 7 || !dense(transitions)) throw new Error("context.transitions max 7");
    transitions.forEach(function (t, i) {
      if (!exact(t,["frame","outgoing","incoming"]) || !isInt(t.frame) || t.frame < 1 || t.frame > frames - 1 ||
          (i && t.frame <= transitions[i - 1].frame) || typeof t.outgoing !== "string" || typeof t.incoming !== "string" ||
          !/^[A-Za-z][A-Za-z0-9]*$/.test(t.outgoing) || !/^[A-Za-z][A-Za-z0-9]*$/.test(t.incoming)) throw new Error("context transition " + i + " shape/order");
    });
    var allCh = ["x", "y"].concat(joints);
    function canonChannel(tok, no) {
      var hits = allCh.filter(function (c) { return c.toLowerCase() === tok.toLowerCase(); });
      if (hits.length !== 1) fail(no, "ambiguous or unknown channel '" + tok + "'");
      return hits[0];
    }

    var clauses = [], no = 0;
    text.split("\n").forEach(function (line) {
      line=line.replace(/\r$/,"");if(line.includes("\r"))fail(no+1,"embedded carriage return");
      if (!line.trim()) return; // blank lines allowed
      line.split(";").forEach(function (c) {
        if (!c.trim()) fail(++no, "empty semicolon clause");
        clauses.push({ no: ++no, text: c.trim() });
      });
    });
    if (!clauses.length || clauses.length > 7) throw new Error("need 1..7 clauses");

    var out = [], prevZ = -1, prevB = -1;
    clauses.forEach(function (cl) {
      var m = cl.text.match(RE);
      if (!m) fail(cl.no, "expected 'at frame I smooth A into B with B frames before and A frames after strength S curve C channels X+Y'");
      var frame = parseInt(m[1], 10), outA = m[2], inA = m[3], B = parseInt(m[4], 10), A = parseInt(m[5], 10);
      var S = parseFloat(m[6]), curve = m[7].toLowerCase(), chans = m[8].split("+");
      var match = transitions.filter(function (t) {
        return t.frame === frame && t.outgoing.toLowerCase() === outA.toLowerCase() && t.incoming.toLowerCase() === inA.toLowerCase();
      });
      if (match.length !== 1) fail(cl.no, "no unique exact frame+action pair match for frame " + frame + " " + outA + "->" + inA);
      if (frame <= prevB) fail(cl.no, "windows must ascend by frame");
      if (B < 1 || B > 12 || A < 1 || A > 12) fail(cl.no, "before/after must be 1..12");
      if (S < 0 || S > 1) fail(cl.no, "strength out of 0..1");
      var a = frame - B, z = frame + A;
      if (a < 0 || z > frames - 1) fail(cl.no, "anchors outside 0..frames-1");
      if (a <= prevZ) fail(cl.no, "window overlaps previous window including endpoints");
      prevZ = z; prevB = frame;
      var seen = Object.create(null), list = [];
      chans.forEach(function (c) {
        var cc = canonChannel(c, cl.no);
        if (seen[cc]) fail(cl.no, "duplicate channel " + cc);
        seen[cc] = 1; list.push(cc);
      });
      out.push({ boundary: frame, before: B, after: A, strength: S, curve: curve, channels: list });
    });
    return out;
  }

  return { parse: parse };
});