/* Vibe compiler, corrected to use actual throw-on-invalid Forge API and type-dependent reset. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Direction3Build = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var TYPES = ["crystal","lantern","pine","flower","rock","arch","twistedSpire","shell"];
  var isInt = function (v) { return typeof v === "number" && Number.isFinite(v) && Math.floor(v) === v; };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  function retune(o) {
    var tall=o.type==="pine"||o.type==="twistedSpire";
    var y=clamp(o.size[0]*(tall?1.5:1+(o.seed%35)/100),.12,1.15);
    o.size=[o.size[0],Math.round(y*1000)/1000,o.size[2]];
    o.glow=o.type==="lantern"?.18:0;
  }
  function build(intent, D) {
    if (!intent || intent.version !== 1 || !Array.isArray(intent.groups) ||
        !intent.settings || !Array.isArray(intent.edits)) throw new Error("bad intent shape");
    var groups = intent.groups, st = intent.settings;
    if (!groups.length || groups.length > 8) throw new Error("groups 1..8");
    var seen = Object.create(null), total = 0;
    groups.forEach(function (g) {
      if (!g || TYPES.indexOf(g.type) < 0 || seen[g.type] ||
          !isInt(g.count) || g.count < 1 || g.count > 12) throw new Error("bad group");
      seen[g.type] = 1; total += g.count;
    });
    if (total < 1 || total > 12) throw new Error("total 1..12");
    var palette = D.palettes && D.palettes[st.palette];
    if (!Array.isArray(palette) || !palette.length) throw new Error("unknown palette");
    var types = groups.map(function (g) { return g.type; });
    var design = D.defaultDesign({ types: types, count: total, layout: st.layout,
      palette: palette, seed: st.seed, detail: st.detail, motion: st.motion });
    var inst = design.instances;
    if (!Array.isArray(inst) || inst.length !== total) throw new Error("instance count mismatch");
    var k = 0;
    groups.forEach(function (g) {
      for (var i = 0; i < g.count; i++, k++) {
        if (inst[k].type !== g.type) { inst[k].type = g.type; retune(inst[k]); }
        if(inst[k].type!==g.type)throw Error('group type mismatch');
      }
    });
    intent.edits.forEach(function (e) {
      var idx = e.index - 1;
      if (!isInt(e.index) || idx < 0 || idx >= inst.length) throw new Error("bad edit index");
      var t = inst[idx];
      ["pos","color","size","rot","motion","glow","shine"].forEach(function (f) {
        if (Object.prototype.hasOwnProperty.call(e, f))
          t[f] = Array.isArray(e[f]) ? e[f].slice() : e[f];
      });
    });
    design.seconds = st.seconds; design.fps = st.fps; design.resolution = st.resolution;
    design.background = st.background; design.ground = st.ground;
    design.camera.mode = st.camera;
    design.camera.yaw = st.yaw; design.camera.arc = st.arc;
    design.camera.pitch = st.pitch; design.camera.distance = st.distance;
    design.approved = false;
    D.validateDesign(design);
    return design;
  }
  return { build: build };
});