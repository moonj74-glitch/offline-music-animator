'use strict';
// General lip-sync route for any explicitly selected short shot (not only the synthetic samples):
//   intake      TextGrid + mono/stereo PCM WAV -> bound per-frame preview (exact independent rebuild on every later use)
//   dynamics    bound preview + mono PCM16 WAV energy -> unapproved vowel-opening correction patch (or an honest "no patch")
//   sing-plan   preview + patch + geometry + still -> baseline/candidate plans in the installed `sing` command's own format
//   pair-frames same inputs -> paired original/candidate PNG frames via the installed sing_render CPU rig (no movie, no audio out)
//   pair-verify any pair-sequence folder -> strict read-only verification (structure, every byte, decoded pixels, diffs)
// Reuses the tested modules in ../vendor/lipsync unchanged (see vendor/PROVENANCE.json). Every path goes through ./guard first.
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const G = require('./guard'), PNG = require('./png'), integrity = require('./integrity'), PM = require('./pair-manifest');
const V = path.join(__dirname, '..', 'vendor', 'lipsync');
const LAB = 'C:\\Users\\jason\\api-programs\\gpu-animation-lab', PY = path.join(LAB, 'python', 'cpython-3.10-windows-x86_64-none', 'python.exe'); // same interpreter as the installed sing.js
const need = (v, m) => { if (!v) throw Error(m); }, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), json = o => Buffer.from(JSON.stringify(o, null, 2) + '\n');
const LIM = { grid: 4 << 20, wav: 128 << 20, json: 8 << 20, geometry: 100000, image: 64 << 20 };
const SIDE = PM.SIDE, PAIR_KINDS = PM.KINDS, outsideSame = PM.outsideSame;
const BUDGET = Object.freeze({ maxPairs: 600, maxPixels: 600_000_000, maxBytes: 1_500_000_000, totalMs: 1_800_000 });

let D = null;
function deps() { // integrity first, then the unchanged vendor modules
  if (D) return D; integrity.check();
  const W = require(path.join(V, 'vocal-wav')), core = require(path.join(V, 'alignment-review-core'));
  D = { decodeText: require(path.join(V, 'alignment-import')).decodeText, buildAlignmentPreview: require(path.join(V, 'build-alignment-preview')).buildAlignmentPreview, core, Wav: W, sha: G.sha,
    I: require(path.join(V, 'intake-core')), Q: require(path.join(V, 'bound-cue-patch')), A: require(path.join(V, 'audio-guided-core')), R: require(path.join(V, 'review-compare')) };
  return D;
}
const parseJson = (d, x) => d.Q.parseJSON(new TextDecoder('utf-8', { fatal: true }).decode(x.bytes));
const F = (p, role, ext, limit) => ({ path: p, role, kind: 'file', ext, limit });
const OUT = p => ({ path: p, role: 'Output folder', kind: 'dir' });
const SRC = { grid: o => F(o.grid, 'TextGrid', ['.textgrid'], LIM.grid), wav: o => F(o.wav, 'WAV', ['.wav'], LIM.wav), preview: o => F(o.preview, 'Bound preview', ['.json'], LIM.json),
  patch: o => F(o.patch, 'Correction patch', ['.json'], LIM.json), geometry: o => F(o.geometry, 'Geometry', ['.json'], LIM.geometry), image: o => F(o.image, 'Still image', ['.png'], LIM.image) };
function open(o, keys, withOut = true) { // all lexical, then all canonical, then stable reads
  const spec = Object.fromEntries(keys.map(k => [k, SRC[k](o)])); if (withOut) spec.out = OUT(o.out);
  const c = G.resolveAll(spec), r = Object.fromEntries(keys.map(k => [k, G.readStable(c[k])])); return { c, r };
}
function failInto(dir, kind, extra, e) { try { G.writeNew(dir, 'INCOMPLETE - NOT FOR USE.json', json({ kind: kind + '-incomplete', complete: false, approved: false, error: String(e.message).slice(0, 4000), ...extra })); } catch (_) {} }

function intake(o) {
  need(['phones', 'phone', 'phonemes', 'MAU'].includes(o.tier) || /^[A-Za-z0-9 _-]{1,40}$/.test(o.tier || ''), 'tier: name of the TextGrid phone tier (letters, digits, space, _ or -)');
  need([24, 25, 30].includes(o.fps) && Number.isSafeInteger(o.frames) && o.frames >= 2 && o.frames <= o.fps * 1200, 'fps 24/25/30 and 2..(fps*1200) frames');
  const d = deps(), { c, r } = open(o, ['grid', 'wav']);
  const review = d.I.buildIntake({ gridBytes: new Uint8Array(r.grid.bytes), wavBytes: new Uint8Array(r.wav.bytes), gridName: path.basename(r.grid.path), tierName: o.tier, fps: o.fps, totalFrames: o.frames }, d);
  G.unchanged([r.grid, r.wav]); const raw = json(review), dir = G.freshFolder(c.out, 'Studio Vocal Intake');
  const receipt = { kind: 'moon-studio-vocal-intake', approved: false, renderReady: false, requiresReview: true, sourceAlignment: { name: path.basename(r.grid.path), sha256: r.grid.sha256 },
    sourceWav: { name: path.basename(r.wav.path), sha256: r.wav.sha256 }, previewSha256: G.sha(raw), audioBinding: review.audioBinding, warnings: review.warnings, diagnostics: review.diagnostics,
    note: 'Timing preview from a supplied alignment; no singing recognition. Warnings/diagnostics must be reviewed before any render.' };
  G.writeNew(dir, 'Bound Preview.json', raw); G.writeNew(dir, 'Intake Receipt.json', json(receipt));
  return { ...receipt, directory: dir, preview: path.join(dir, 'Bound Preview.json') };
}
function verified(o, keys) { // preview must rebuild exactly from the raw TextGrid + WAV; optional patch must verify against it
  const d = deps(), { c, r } = open(o, keys, 'out' in o);
  const review = parseJson(d, r.preview); d.I.verifyIntake(review, new Uint8Array(r.grid.bytes), new Uint8Array(r.wav.bytes), d);
  const patch = r.patch ? parseJson(d, r.patch) : null, edits = patch ? d.Q.verifyPatch(review, r.preview.sha256, patch, d.core) : null;
  return { d, c, r, review, patch, edits };
}
function dynamics(o) {
  need(Number.isSafeInteger(o.start) && Number.isSafeInteger(o.end) && typeof o.amount === 'number' && ['accent', 'restrain', 'contrast'].includes(o.mode), 'start/end integers, amount 0..1, mode accent|restrain|contrast');
  const d = deps(), { c, r } = open(o, ['grid', 'wav', 'preview']);
  const src = d.A.reviewSource({ gridBytes: new Uint8Array(r.grid.bytes), wavBytes: new Uint8Array(r.wav.bytes), previewBytes: new Uint8Array(r.preview.bytes) }, d, d.I, d.Q);
  const cand = d.A.candidate(src, { start: o.start, end: o.end, amount: o.amount, mode: o.mode }, d.core, d.Q);
  G.unchanged([r.grid, r.wav, r.preview]); const dir = G.freshFolder(c.out, 'Studio Vowel Dynamics');
  const report = { kind: 'moon-studio-vowel-dynamics-report', approved: false, renderReady: false, requiresReview: true, sourcePreviewSha256: r.preview.sha256, sourceWavSha256: r.wav.sha256,
    controls: { start: o.start, end: o.end, amount: o.amount, mode: o.mode }, energy: { method: src.envelope.method, flat: src.envelope.flat, lowRms: src.envelope.lowRms, highRms: src.envelope.highRms, perFrame: src.envelope.rows.map(x => x.normalized) },
    changedFrames: cand.proposal.changedFrames, skippedFrames: cand.proposal.skippedFrames, patchWritten: !!cand.patch,
    note: 'Relative PCM energy only: not singing, lyric, pitch or phone recognition. A person must review the result.' };
  if (cand.patch) G.writeNew(dir, 'Vowel Dynamics Patch.json', json(cand.patch));
  G.writeNew(dir, 'Energy and Candidate Report.json', json(report));
  return { directory: dir, patch: cand.patch ? path.join(dir, 'Vowel Dynamics Patch.json') : null, changedFrames: cand.proposal.changedFrames, flatEnergy: src.envelope.flat };
}
function plans(v, outDir, names) {
  const g = parseJson(v.d, v.r.geometry);
  need(g && g.audio === path.basename(v.r.wav.path) && g.image === path.basename(v.r.image.path), 'Geometry "audio"/"image" names must equal the selected WAV and still');
  need(v.edits.changedFrames.length > 0, 'Patch changes no frame');
  const files = { image: v.r.image.path, audio: v.r.wav.path, baseline: path.join(outDir, names[0]), candidate: path.join(outDir, names[1]) };
  const b = v.d.R.plan(v.review, v.patch, g, v.r.preview.sha256, files);
  need(b.receipt.sourceMediaHashes.audio === v.r.wav.sha256 && b.receipt.sourceMediaHashes.image === v.r.image.sha256 && eq(b.receipt.changedFrames, v.edits.changedFrames), 'Plan disagrees with the verified patch or media');
  return b;
}
const SIX = ['grid', 'wav', 'preview', 'patch', 'geometry', 'image'];
function singPlan(o) {
  const v = verified(o, SIX), dir = G.freshFolder(v.c.out, 'Studio Sing Plans');
  try {
    const b = plans(v, dir, ['TEST - baseline.mp4', 'TEST - candidate.mp4']); G.unchanged(SIX.map(k => v.r[k]));
    const strip = p => { const { lossless, ...rest } = p; return { ...rest, lossless: true }; }; // installed sing: ALAC so PCM is preserved
    G.writeNew(dir, 'baseline-sing-plan.json', json(strip(b.baseline))); G.writeNew(dir, 'candidate-sing-plan.json', json(strip(b.candidate)));
    G.writeNew(dir, 'Sing Plan Receipt.json', json({ ...b.receipt, kind: 'moon-studio-sing-plans', patchSha256: v.r.patch.sha256, geometrySha256: v.r.geometry.sha256,
      howToRender: 'node music-video.js sing "<plan>" (preflight) then add --run, or --compare "NEW.mp4" --run, from the installed app folder' }));
    return { directory: dir, baseline: path.join(dir, 'baseline-sing-plan.json'), candidate: path.join(dir, 'candidate-sing-plan.json'), changedFrames: b.receipt.changedFrames };
  } catch (e) { failInto(dir, 'moon-studio-sing-plans', {}, e); throw e; }
}
function pyEnv() { // same isolation as the installed app's safeEnv (no user site, no network proxying, single-threaded math)
  const env = {}; for (const k of ['SystemRoot', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS', 'USERPROFILE']) if (process.env[k]) env[k] = process.env[k];
  return Object.assign(env, { OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1', PYTHONNOUSERSITE: '1', PYTHONUNBUFFERED: '1', HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', NO_PROXY: '' });
}
const worstPng = (W, H) => Math.ceil(H * (W * 3 + 1) * 1.01) + 4096; // shortcut: estimate; the pixel bridge enforces actual bytes
function pairFrames(o, opt = {}) {
  const budget = { ...BUDGET, ...(opt.budget || {}) };
  need(Number.isSafeInteger(o.first) && Number.isSafeInteger(o.last), 'first/last must be integers');
  const v = verified(o, SIX), n = v.review.source.totalFrames, fps = v.review.source.fps, src = PNG.decode(v.r.image.bytes), W = src.width, H = src.height;
  need(W % 2 === 0 && H % 2 === 0, 'Still must have even width and height (installed sing rule)');
  need(o.first >= 0 && o.last <= n - 1 && o.first < o.last, `Range must be contiguous first < last within 0..${n - 1}`);
  const count = o.last - o.first + 1, worst = 2 * count * worstPng(W, H);
  need(count <= budget.maxPairs, `Over budget: ${count} pairs > ${budget.maxPairs}`); need(2 * count * W * H <= budget.maxPixels, `Over budget: ${2 * count * W * H} pixels > ${budget.maxPixels}`);
  need(worst <= budget.maxBytes, `Over budget: worst-case PNG bytes ${worst} > ${budget.maxBytes}`);
  const st = fs.statfsSync(v.c.out.path); need(st.bavail * st.bsize >= 2 * worst, 'Not enough free disk space for the worst case');
  const dir = G.freshFolder(v.c.out, 'Studio Vocal Pair Frames'), rows = [];
  try {
    const b = plans(v, dir, ['NOT RENDERED - baseline.mp4', 'NOT RENDERED - candidate.mp4']);
    G.writeNew(dir, 'baseline-plan.json', json(b.baseline)); G.writeNew(dir, 'candidate-plan.json', json(b.candidate));
    G.writeNew(dir, 'sequence-request.json', json({ first: o.first, last: o.last, imageSha256: v.r.image.sha256, maxBytes: budget.maxBytes, maxSeconds: budget.totalMs / 1000, stopAfterPairs: opt.stopAfterPairs ?? null }));
    const r = cp.spawnSync(PY, ['-I', '-S', '-B', path.join(__dirname, 'pair-pixels.py'), dir, V], { encoding: 'utf8', timeout: budget.totalMs, windowsHide: true, env: pyEnv() });
    const rf = path.join(dir, 'sequence-rows.jsonl'); if (fs.existsSync(rf)) rows.push(...fs.readFileSync(rf, 'utf8').split('\n').filter(Boolean).map(JSON.parse));
    need(r.status === 0, 'Frame rendering failed: ' + (r.stderr || r.error?.message || '').trim().split('\n').slice(-1)[0]);
    const pre = JSON.parse(fs.readFileSync(path.join(dir, 'renderer-preflight.json'), 'utf8'));
    for (const x of pre.rendererDryRun) need(x.mode === 'dry-run' && x.frames === n && x.audioSamples === v.review.audioBinding.sampleFrames, 'Renderer preflight disagrees with the bound audio');
    need(pre.width === W && pre.height === H, 'Renderer decoded a different image size');
    need(rows.length === count && rows.every((q, i) => q.index === i && q.frame === o.first + i), 'Pair rows missing or out of order');
    const selected = new Set(v.edits.changedFrames), changed = [], selectedSame = [];
    for (const q of rows) {
      need(eq(q.baselineControls, v.review.previewKeys[q.frame].slice(1)) && eq(q.candidateControls, b.candidate.keys[q.frame].slice(1)), 'Controls differ from the plans at frame ' + q.frame);
      const bytes = {};
      for (const t of ['original', 'candidate']) {
        const buf = fs.readFileSync(path.join(dir, q[t].name)), dd = PNG.decode(buf), raw = G.sha(dd.bgr);
        need(G.sha(buf) === q[t].sha256 && buf.length === q[t].bytes && dd.width === W && dd.height === H && raw === (t === 'original' ? q.rawBaselineSha256 : q.rawCandidateSha256), 'Written PNG does not verify: ' + q[t].name);
        need(outsideSame(dd.bgr, src.bgr, W, pre.mouthRect), 'Pixels outside the mouth changed at frame ' + q.frame);
        q[t].decoded = { width: W, height: H, rawBgrSha256: raw }; bytes[t] = buf;
      }
      need(q.outsideMouthUnchanged && (q.diffPixels === 0) === bytes.original.equals(bytes.candidate), 'Difference evidence inconsistent at frame ' + q.frame);
      if (!selected.has(q.frame)) need(q.diffPixels === 0, 'Unselected frame ' + q.frame + ' changed');
      if (q.diffPixels) changed.push(q.frame); else if (selected.has(q.frame)) selectedSame.push(q.frame);
    }
    G.unchanged(SIX.map(k => v.r[k]));
    const sideFiles = Object.fromEntries(SIDE.map(nm => [nm, G.sha(fs.readFileSync(path.join(dir, nm)))]));
    const manifest = { schemaVersion: 1, kind: PAIR_KINDS[0], approved: false, renderReady: false, requiresReview: true, complete: true, movieRendered: false, audioEncoded: false, singingRecognitionClaimed: false,
      sources: Object.fromEntries(SIX.map(k => [k, { name: path.basename(v.r[k].path), sha256: v.r[k].sha256, bytes: v.r[k].bytes.length }])), audioBinding: v.review.audioBinding, rendererPreflight: pre.rendererDryRun,
      engine: 'installed sing_render.py (vendor copy, CPU, still image, no tracking) via lib/pair-pixels.py; PNG via cv2.imencode', codeIntegrity: integrity.summary(),
      fps, totalFrames: n, width: W, height: H, mouthRect: pre.mouthRect, selectedFrames: v.edits.changedFrames, changedFrames: changed, selectedButPixelIdentical: selectedSame,
      range: { first: o.first, last: o.last, count }, naming: 'original/frame-NNNNNN.png and candidate/frame-NNNNNN.png; index 0 = source frame ' + o.first,
      totalBytes: rows.reduce((s, q) => s + q.original.bytes + q.candidate.bytes, 0), budget: { ...budget, worstCaseBytes: worst }, sideFiles, pairs: rows };
    G.writeNew(dir, 'Pair Sequence Manifest.json', json(manifest));
    return { directory: dir, manifest };
  } catch (e) { failInto(dir, PAIR_KINDS[0], { range: { first: o.first, last: o.last, count }, recordedPairs: rows.length, pairs: rows }, e); throw e; }
}

// ---- pair-verify: any pair folder, nothing trusted from the manifest until it is checked; read-only ----
function listMembers(root) { // metadata only; refuses links, unexpected folders and anything not a plain file
  const out = new Map();
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    const p = path.join(root, e.name), st = fs.lstatSync(p); need(!st.isSymbolicLink(), 'Link inside the pair folder: ' + e.name);
    if (st.isDirectory()) { need(e.name === 'original' || e.name === 'candidate', 'Unexpected folder ' + e.name);
      for (const f of fs.readdirSync(p, { withFileTypes: true })) { const q = path.join(p, f.name), s2 = fs.lstatSync(q); need(s2.isFile() && !s2.isSymbolicLink(), 'Unexpected entry ' + e.name + '/' + f.name); out.set(e.name + '/' + f.name, s2.size); } }
    else { need(st.isFile(), 'Unexpected entry ' + e.name); out.set(e.name, st.size); }
  }
  return out;
}
function pairVerify(o) {
  need(o.expect === undefined || PM.H64.test(o.expect), '--expect must be a 64-character lowercase SHA-256');
  const d = deps(), c = G.resolveAll({ folder: { path: o.folder, role: 'Pair folder', kind: 'dir' } }).folder;
  const members = listMembers(c.path), mname = PM.NAMES.filter(n => members.has(n)); need(mname.length === 1, 'Exactly one pair manifest expected');
  need(members.get(mname[0]) <= PM.LIMITS.maxManifest, 'Manifest too large');
  const mb = G.readStable({ path: path.join(c.path, mname[0]), size: members.get(mname[0]), mtimeMs: fs.statSync(path.join(c.path, mname[0])).mtimeMs });
  if (o.expect) need(mb.sha256 === o.expect, 'Manifest SHA-256 differs from --expect');
  const m = d.Q.parseJSON(new TextDecoder('utf-8', { fatal: true }).decode(mb.bytes)); PM.check(m, d.Wav); // forged/odd manifests stop here, before any PNG read
  const expected = new Set(PM.members(m, mname[0]));
  need(members.size === expected.size && [...members.keys()].every(k => expected.has(k)), 'Missing, extra or renamed files in the pair folder');
  for (const p of m.pairs) for (const t of ['original', 'candidate']) need(members.get(p[t].name) === p[t].bytes, 'Byte size differs: ' + p[t].name);
  if (m.sideFiles) for (const s of SIDE) need(G.sha(fs.readFileSync(path.join(c.path, s))) === m.sideFiles[s], 'Side file changed: ' + s);
  PM.rowsAgree(fs.readFileSync(path.join(c.path, 'sequence-rows.jsonl'), 'utf8'), m);
  let ref = null; const changed = [];
  for (const p of m.pairs) {
    const img = {};
    for (const t of ['original', 'candidate']) {
      const b = fs.readFileSync(path.join(c.path, p[t].name)); need(b.length === p[t].bytes && G.sha(b) === p[t].sha256, 'PNG bytes differ from the manifest: ' + p[t].name);
      const x = PNG.decode(b); need(x.width === m.width && x.height === m.height, 'Decoded size differs: ' + p[t].name);
      need(G.sha(x.bgr) === (t === 'original' ? p.rawBaselineSha256 : p.rawCandidateSha256), 'Decoded pixels differ from the recorded hash: ' + p[t].name); img[t] = x.bgr;
    }
    if (!ref) ref = img.original;
    const dd = PM.diff(img.original, img.candidate); need(dd.diffPixels === p.diffPixels && dd.maxAbsDiff === p.maxAbsDiff, 'Recomputed difference differs at frame ' + p.frame);
    need(outsideSame(img.original, ref, m.width, m.mouthRect) && outsideSame(img.candidate, ref, m.width, m.mouthRect), 'Pixels outside the mouth differ from the first frame at frame ' + p.frame + ' (only still-image shots are supported)');
    if (dd.diffPixels) changed.push(p.frame);
  }
  need(eq(changed, m.changedFrames), 'Changed frames differ');
  G.unchanged([mb]);
  return { verified: true, folder: c.path, manifestName: mname[0], manifestSha256: mb.sha256, expectMatched: o.expect ? true : null, kind: m.kind, fps: m.fps, totalFrames: m.totalFrames, range: m.range,
    width: m.width, height: m.height, changedFrames: changed, pngFiles: 2 * m.pairs.length, totalBytes: m.totalBytes, audioBinding: m.audioBinding, approved: false,
    note: 'Structure, every byte, decoded pixels and differences verified. The manifest SHA identifies this export; compare it with the one you recorded when you made it. Not a lip-sync quality judgement.' };
}
module.exports = { intake, dynamics, singPlan, pairFrames, pairVerify, BUDGET, PY };
