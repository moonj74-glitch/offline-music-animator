/* Shared rules for vocal pair-sequence folders, used by `studio pair-verify` (Node) and the lip-sync player (browser).
   General: no sample hash pins. A manifest is trusted only after every structural rule below holds; then bytes and pixels are checked by the caller. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.PairManifest = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KINDS = ['moon-studio-vocal-pair-sequence', 'moon-vocal-character-frame-sequence-test', 'moon-vocal-dynamics-frame-sequence-test'];
  var SIDE = ['baseline-plan.json', 'candidate-plan.json', 'renderer-preflight.json', 'sequence-request.json', 'sequence-rows.jsonl'];
  var NAMES = ['Pair Sequence Manifest.json', 'Pair Sequence Manifest TEST.json'];
  var LIMITS = Object.freeze({ maxPairs: 720, maxPng: 64 * 1048576, maxTotal: 4000000000, maxManifest: 64 * 1048576 });
  var ROW_KEYS = ['index', 'frame', 'baselineControls', 'candidateControls', 'rawBaselineSha256', 'rawCandidateSha256', 'diffPixels', 'maxAbsDiff', 'outsideMouthUnchanged', 'original', 'candidate'].sort().join();
  var H64 = /^[0-9a-f]{64}$/;
  function need(v, m) { if (!v) throw new Error(m); }
  function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function isInt(x) { return Number.isSafeInteger(x); }
  function pngName(t, i) { return t + '/frame-' + String(i).padStart(6, '0') + '.png'; }
  function check(m, Wav) {
    need(m && Object.getPrototypeOf(m) === Object.prototype && m.schemaVersion === 1 && KINDS.indexOf(m.kind) >= 0, 'Not a supported pair-sequence manifest');
    need(m.complete === true && m.approved === false && m.renderReady === false && m.requiresReview === true && m.movieRendered === false && m.audioEncoded === false && m.singingRecognitionClaimed === false, 'Manifest flags must say complete, unapproved, no movie/audio/recognition');
    need(isInt(m.fps) && [24, 25, 30].indexOf(m.fps) >= 0 && isInt(m.totalFrames) && m.totalFrames >= 2 && m.totalFrames <= m.fps * 1200, 'Bad fps/totalFrames');
    need(isInt(m.width) && isInt(m.height) && m.width >= 2 && m.height >= 2 && m.width <= 3840 && m.height <= 2160, 'Bad dimensions');
    var R = m.range; need(R && isInt(R.first) && isInt(R.last) && R.first >= 0 && R.first < R.last && R.last < m.totalFrames && R.count === R.last - R.first + 1 && R.count <= LIMITS.maxPairs, 'Bad or over-budget range');
    var r = m.mouthRect; need(Array.isArray(r) && r.length === 4 && r.every(isInt) && r[0] >= 0 && r[1] >= 0 && r[0] < r[2] && r[1] < r[3] && r[2] <= m.width && r[3] <= m.height, 'Bad mouthRect');
    need(m.audioBinding && H64.test(m.audioBinding.sha256), 'Missing audio binding'); Wav.validateBinding(m.audioBinding, m.fps, m.totalFrames);
    need(m.sources && m.sources.wav && m.sources.wav.sha256 === m.audioBinding.sha256, 'Source WAV and audio binding disagree');
    need(Array.isArray(m.pairs) && m.pairs.length === R.count && Array.isArray(m.changedFrames), 'Pair rows/changed frames missing');
    m.pairs.forEach(function (p, i) {
      need(p && Object.keys(p).sort().join() === ROW_KEYS, 'Pair row fields differ at ' + i);
      need(p.index === i && p.frame === R.first + i && isInt(p.diffPixels) && p.diffPixels >= 0 && p.diffPixels <= m.width * m.height && isInt(p.maxAbsDiff) && p.maxAbsDiff >= 0 && p.maxAbsDiff <= 255 && (p.diffPixels === 0) === (p.maxAbsDiff === 0) && p.outsideMouthUnchanged === true, 'Pair row values invalid at ' + i);
      need(H64.test(p.rawBaselineSha256) && H64.test(p.rawCandidateSha256) && (p.diffPixels === 0) === (p.rawBaselineSha256 === p.rawCandidateSha256), 'Pair raw hash invalid at ' + i);
      ['original', 'candidate'].forEach(function (t) { var f = p[t]; need(f && f.name === pngName(t, i) && H64.test(f.sha256) && isInt(f.bytes) && f.bytes > 0 && f.bytes <= LIMITS.maxPng, 'File entry invalid at ' + i + ' (' + t + ')'); });
      [p.baselineControls, p.candidateControls].forEach(function (c) { need(Array.isArray(c) && c.length === 2 && c.every(function (x) { return typeof x === 'number' && x >= 0 && x <= 1; }), 'Controls invalid at ' + i); });
    });
    var total = m.pairs.reduce(function (s, p) { return s + p.original.bytes + p.candidate.bytes; }, 0); need(total === m.totalBytes && total <= LIMITS.maxTotal, 'totalBytes mismatch or over budget');
    need(eq(m.changedFrames, m.pairs.filter(function (p) { return p.diffPixels > 0; }).map(function (p) { return p.frame; })), 'changedFrames disagree with pair rows');
    if (m.kind === KINDS[0]) need(m.sideFiles && SIDE.every(function (s) { return H64.test(m.sideFiles[s]); }) && Object.keys(m.sideFiles).length === SIDE.length, 'Studio manifest must list side-file hashes');
    return m;
  }
  function members(m, manifestName) { return [manifestName].concat(SIDE, m.pairs.reduce(function (a, p) { a.push(p.original.name, p.candidate.name); return a; }, [])); }
  // The manifest adds what was decoded to each picture's entry after the rows are written, so those entries are compared field by field.
  function rowsAgree(text, m) {
    var rows = text.split('\n').filter(Boolean).map(function (l) { return JSON.parse(l); });
    need(rows.length === m.pairs.length && rows.every(function (q, i) { var p = m.pairs[i];
      return ['baselineControls', 'candidateControls', 'outsideMouthUnchanged'].every(function (k) { return eq(q[k], p[k]); }) && ['original', 'candidate'].every(function (t) { return ['name', 'bytes', 'sha256'].every(function (k) { return q[t][k] === p[t][k]; }); }) && ['index', 'frame', 'rawBaselineSha256', 'rawCandidateSha256', 'diffPixels', 'maxAbsDiff'].every(function (k) { return q[k] === p[k]; }); }), 'sequence-rows.jsonl disagrees with the manifest');
  }
  function diff(a, b) { var n = 0, mx = 0; for (var i = 0; i < a.length; i += 3) { var x = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (x) { n++; if (x > mx) mx = x; } } return { diffPixels: n, maxAbsDiff: mx }; }
  function outsideSame(a, ref, W, rect) { var x0 = rect[0], y0 = rect[1], x1 = rect[2], y1 = rect[3], H = a.length / 3 / W;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { if (x >= x0 && x < x1 && y >= y0 && y < y1) continue; var i = (y * W + x) * 3; if (a[i] !== ref[i] || a[i + 1] !== ref[i + 1] || a[i + 2] !== ref[i + 2]) return false; } return true; }
  return Object.freeze({ KINDS: KINDS, SIDE: SIDE, NAMES: NAMES, LIMITS: LIMITS, H64: H64, check: check, members: members, rowsAgree: rowsAgree, diff: diff, outsideSame: outsideSame, pngName: pngName });
});
