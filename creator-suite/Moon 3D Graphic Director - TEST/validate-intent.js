/* Perplexity independent intent validator; array descriptors/symbols hardened locally. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Direction3Validate = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TYPES = ['crystal', 'lantern', 'pine', 'flower', 'rock', 'arch', 'twistedSpire', 'shell'];
  var MOTION = ['still', 'spin', 'bob', 'rock', 'orbit'], HEX = /^#[0-9a-fA-F]{6}$/;
  var SET = { layout: ['row', 'ring', 'grove', 'cluster'], palette: ['night', 'forest', 'winter', 'sunset', 'neon'], motion: MOTION,
    resolution: ['640x360', '960x540', '1280x720'], camera: ['static', 'orbit', 'dolly', 'crane'] };
  var hop = Object.prototype.hasOwnProperty;
  function bad(p, m) { throw new Error('Direction3Validate: ' + p + ' ' + m); }
  function obj(o, keys, p, optional) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) bad(p, 'must be a plain object');
    var pr = Object.getPrototypeOf(o);
    if (pr !== Object.prototype && pr !== null) bad(p, 'must have a plain prototype');
    var own = Object.getOwnPropertyNames(o);
    if (Object.getOwnPropertySymbols(o).length) bad(p, 'has symbol keys');
    own.forEach(function (k) {
      if (keys.indexOf(k) < 0) bad(p, 'has unknown key "' + k + '"');
      var d = Object.getOwnPropertyDescriptor(o, k);
      if (!hop.call(d, 'value') || !d.enumerable) bad(p + '.' + k, 'must be a plain data property');
    });
    if (!optional) keys.forEach(function (k) { if (own.indexOf(k) < 0) bad(p, 'missing key "' + k + '"'); });
    return own;
  }
  function arr(a, p) {
    if (!Array.isArray(a) || Object.getPrototypeOf(a) !== Array.prototype) bad(p, 'must be an array');
    if (a.length>12 || Object.getOwnPropertySymbols(a).length || Object.getOwnPropertyNames(a).length !== a.length + 1) bad(p, 'must be dense with no extra properties');
    for (var i = 0; i < a.length; i++) { var d = Object.getOwnPropertyDescriptor(a, i); if (!d || !hop.call(d, 'value')||!d.enumerable) bad(p + '[' + i + ']', 'must be a plain element'); }
    return a;
  }
  function num(v, lo, hi, p) { if (typeof v !== 'number' || !isFinite(v) || v < lo || v > hi) bad(p, 'must be a finite number in ' + lo + '..' + hi); }
  function int(v, lo, hi, p) { num(v, lo, hi, p); if (Math.floor(v) !== v) bad(p, 'must be an integer'); }
  function en(v, list, p) { if (list.indexOf(v) < 0) bad(p, 'must be one of ' + list.join('|')); }
  function vec(v, lo, hi, p) { arr(v, p); if (v.length !== 3) bad(p, 'must have exactly 3 numbers'); v.forEach(function (x, i) { num(x, lo, hi, p + '[' + i + ']'); }); }
  function validate(s) {
    obj(s, ['version', 'groups', 'settings', 'edits'], 'scene');
    if (s.version !== 1) bad('version', 'must be 1');
    arr(s.groups, 'groups');
    if (s.groups.length < 1 || s.groups.length > 8) bad('groups', 'must have 1..8 entries');
    var seen = Object.create(null), total = 0;
    s.groups.forEach(function (g, i) {
      var p = 'groups[' + i + ']';
      obj(g, ['type', 'count'], p);
      en(g.type, TYPES, p + '.type'); int(g.count, 1, 12, p + '.count');
      if (hop.call(seen, g.type)) bad(p + '.type', 'is duplicated');
      seen[g.type] = true; total += g.count;
    });
    if (total < 1 || total > 12) bad('groups', 'total count must be 1..12, got ' + total);
    var t = s.settings;
    obj(t, ['layout', 'palette', 'seed', 'detail', 'motion', 'seconds', 'fps', 'resolution', 'background', 'camera', 'yaw', 'arc', 'distance', 'pitch', 'ground'], 'settings');
    ['layout', 'palette', 'motion', 'resolution', 'camera'].forEach(function (k) { en(t[k], SET[k], 'settings.' + k); });
    int(t.seed, 0, 4294967295, 'settings.seed'); int(t.detail, 1, 4, 'settings.detail');
    num(t.seconds, 1, 8, 'settings.seconds');
    if ([24, 25, 30].indexOf(t.fps) < 0) bad('settings.fps', 'must be 24, 25 or 30');
    if (!(t.background === 'lagoon' || t.background === 'dusk' || (typeof t.background === 'string' && HEX.test(t.background)))) bad('settings.background', 'must be lagoon, dusk or #rrggbb');
    num(t.yaw, -180, 180, 'settings.yaw'); num(t.arc, -360, 360, 'settings.arc');
    num(t.distance, 3, 12, 'settings.distance'); num(t.pitch, -20, 60, 'settings.pitch');
    if (t.camera !== 'orbit' && t.arc !== 0) bad('settings.arc', 'nonzero arc requires orbit camera');
    if (typeof t.ground !== 'boolean') bad('settings.ground', 'must be a boolean');
    arr(s.edits, 'edits');
    if (s.edits.length > total) bad('edits', 'cannot exceed total count ' + total);
    var prev = 0;
    s.edits.forEach(function (e, i) {
      var p = 'edits[' + i + ']', own = obj(e, ['index', 'pos', 'color', 'size', 'rot', 'motion', 'glow', 'shine'], p, true);
      if (own.indexOf('index') < 0) bad(p, 'missing key "index"');
      if (own.length < 2) bad(p, 'needs at least one editable field');
      int(e.index, 1, total, p + '.index');
      if (e.index <= prev) bad(p + '.index', 'must be strictly ascending and unique');
      prev = e.index;
      if (own.indexOf('pos') >= 0) { vec(e.pos, -3.2, 3.2, p + '.pos'); if (t.ground && e.pos[1] < 0) bad(p + '.pos[1]', 'must be >= 0 when ground is true'); }
      if (own.indexOf('color') >= 0 && !(typeof e.color === 'string' && HEX.test(e.color))) bad(p + '.color', 'must be #rrggbb');
      if (own.indexOf('size') >= 0) vec(e.size, 0.12, 1.15, p + '.size');
      if (own.indexOf('rot') >= 0) vec(e.rot, -180, 180, p + '.rot');
      if (own.indexOf('motion') >= 0) en(e.motion, MOTION, p + '.motion');
      if (own.indexOf('glow') >= 0) num(e.glow, 0, 1, p + '.glow');
      if (own.indexOf('shine') >= 0) num(e.shine, 0, 1, p + '.shine');
    });
    return s;
  }
  return { validate: validate };
}));