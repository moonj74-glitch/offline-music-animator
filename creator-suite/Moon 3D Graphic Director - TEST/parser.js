/* Claude API parser; explicit own-key check integrated locally. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) { module.exports = api; }
  else { root.Direction3Parser = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var TYPES = {
    crystal: ['crystal', 'crystals'], lantern: ['lantern', 'lanterns'], pine: ['pine', 'pines'],
    flower: ['flower', 'flowers'], rock: ['rock', 'rocks'], arch: ['arch', 'arches'],
    shell: ['shell', 'shells'], twistedSpire: ['twisted spire', 'twisted spires']
  };
  var MOTIONS = ['still', 'spin', 'bob', 'rock', 'orbit'];
  var ENUMS = {
    layout: ['row', 'ring', 'grove', 'cluster'],
    palette: ['night', 'forest', 'winter', 'sunset', 'neon'],
    motion: MOTIONS,
    resolution: ['640x360', '960x540', '1280x720'],
    camera: ['static', 'orbit', 'dolly', 'crane']
  };
  var RANGES = {
    detail: [1, 4, 1], seconds: [1, 8, 0], yaw: [-180, 180, 0], arc: [-360, 360, 0],
    distance: [3, 12, 0], pitch: [-20, 60, 0]
  };
  var HEX = /^#[0-9a-f]{6}$/;
  function fail(m) { throw new Error('Direction3Parser: ' + m); }
  function num(s, lo, hi, intOnly) {
    var re = intOnly ? /^-?\d{1,10}$/ : /^-?(\d{1,10}(\.\d{1,8})?|\.\d{1,8})$/;
    if (typeof s !== 'string' || !re.test(s)) fail('bad number ' + s);
    var v = Number(s);
    if (!isFinite(v) || v < lo || v > hi) fail('out of range ' + s);
    return v === 0 ? 0 : v;
  }
  function vec(parts, lo, hi) {
    if (parts.length !== 3) fail('expected 3 numbers');
    return parts.map(function (p) { return num(p, lo, hi, false); });
  }
  function parseAssets(body) {
    var groups = [], seen = Object.create(null), total = 0;
    var items = body.split(',');
    for (var i = 0; i < items.length; i++) {
      var m = /^(\d{1,2}) ([a-z]+(?: [a-z]+)?)$/.exec(items[i].trim());
      if (!m) fail('bad asset item');
      var n = num(m[1], 1, 12, true), type = null;
      for (var k in TYPES) {
        if (TYPES.hasOwnProperty(k) && TYPES[k][n === 1 ? 0 : 1] === m[2]) type = k;
      }
      if (!type) fail('unknown asset type ' + m[2]);
      if (seen[type]) fail('repeated type');
      seen[type] = 1;
      total += n;
      groups.push({ type: type, count: n });
    }
    if (total < 1 || total > 12) fail('asset total out of range');
    return { groups: groups, total: total };
  }
  function parse(text) {
    if (typeof text !== 'string') fail('text must be string');
    if (text.length > 2000) fail('too long');
    if (!/^[\x20-\x7E\t\r\n]*$/.test(text)) fail('non-ASCII or control characters');
    var clauses = text.toLowerCase().split(';');
    if (clauses.length > 1 && clauses[clauses.length - 1].trim() === '') clauses.pop();
    clauses = clauses.map(function (c) { return c.trim().replace(/\s+/g, ' '); });
    if (!clauses.length || clauses[0].indexOf('assets ') !== 0) fail('first clause must be assets');
    var a = parseAssets(clauses[0].slice(7));
    var s = {
      layout: 'ring', palette: 'night', seed: 24, detail: 2, motion: 'spin', seconds: 2, fps: 24,
      resolution: '640x360', background: 'lagoon', camera: 'orbit', yaw: -28, arc: 45,
      distance: 7.6, pitch: 12, ground: true
    };
    var used = Object.create(null), edits = Object.create(null);
    for (var i = 1; i < clauses.length; i++) {
      var c = clauses[i];
      if (!c) fail('empty clause');
      var t = c.split(' '), cmd = t[0];
      if (cmd === 'asset') {
        if (t.length < 4) fail('bad asset clause');
        var idx = num(t[1], 1, a.total, true), field = t[2], args = t.slice(3);
        var e = edits[idx] || (edits[idx] = { index: idx });
        var map = {at: 'pos', color: 'color', size: 'size', rotation: 'rot',motion: 'motion', glow: 'glow', shine: 'shine'};
        if (!Object.prototype.hasOwnProperty.call(map,field)) fail('unknown asset field');
        var key=map[field];
        if (e.hasOwnProperty(key)) fail('repeated asset field');
        if (key === 'pos') e.pos = vec(args, -3.2, 3.2);
        else if (key === 'size') e.size = vec(args, 0.12, 1.15);
        else if (key === 'rot') e.rot = vec(args, -180, 180);
        else {
          if (args.length !== 1) fail('bad asset value');
          var v = args[0];
          if (key === 'color') { if (!HEX.test(v)) fail('bad color'); e.color = v.toUpperCase(); }
          else if (key === 'motion') { if (MOTIONS.indexOf(v) < 0) fail('bad motion'); e.motion = v; }
          else e[key] = num(v, 0, 1, false);
        }
        continue;
      }
      if (t.length !== 2) fail('bad clause: ' + c);
      if (used[cmd]) fail('duplicate ' + cmd);
      used[cmd] = 1;
      var val = t[1];
      if (ENUMS.hasOwnProperty(cmd)) {
        if (ENUMS[cmd].indexOf(val) < 0) fail('bad ' + cmd);
        s[cmd] = val;
      } else if (RANGES.hasOwnProperty(cmd)) {
        var r = RANGES[cmd];
        s[cmd] = num(val, r[0], r[1], !!r[2]);
      } else if (cmd === 'seed') {
        s.seed = num(val, 0, 4294967295, true);
      } else if (cmd === 'fps') {
        if (['24', '25', '30'].indexOf(val) < 0) fail('bad fps');
        s.fps = Number(val);
      } else if (cmd === 'background') {
        if (val === 'lagoon' || val === 'dusk') s.background = val;
        else if (HEX.test(val)) s.background = val.toUpperCase();
        else fail('bad background');
      } else if (cmd === 'ground') {
        if (val !== 'on' && val !== 'off') fail('bad ground');
        s.ground = val === 'on';
      } else {
        fail('unknown command ' + cmd);
      }
    }
    if (s.camera !== 'orbit') {
      if (used.arc && s.arc !== 0) fail('nonzero arc requires orbit camera');
      s.arc = 0;
    }
    var list = Object.keys(edits).map(function (k) { return edits[k]; })
      .sort(function (x, y) { return x.index - y.index; });
    if (s.ground) {
      list.forEach(function (e) { if (e.pos && e.pos[1] < 0) fail('ground on with negative y'); });
    }
    return { version: 1, groups: a.groups, settings: s, edits: list };
  }
  return { parse: parse };
});