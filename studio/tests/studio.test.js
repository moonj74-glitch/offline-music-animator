'use strict';
// Moon Video Lab Studio QA. Synthetic only, CPU only, headless and muted; no network, API, GPU, movie or audio encoding.
//   set STUDIO_QA_OUT=<existing folder inside C:\Users\jason>   (each run makes a fresh "Studio QA - XXXXXX" subfolder there)
//   optional STUDIO_PLAYWRIGHT=<path to a playwright module> and STUDIO_EDGE=<msedge.exe> for the player checks (skipped otherwise)
//   node --test --test-concurrency=1 studio/tests/studio.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), { pathToFileURL } = require('node:url');
const STUDIO = path.join(__dirname, '..'), G = require('../lib/guard'), PNG = require('../lib/png'), L = require('../lib/lipsync');
const EX = path.join(STUDIO, 'examples', 'synthetic-vocal');
assert.ok(process.env.STUDIO_QA_OUT, 'Set STUDIO_QA_OUT to an existing folder inside C:\\Users\\jason for disposable QA output');
const QA = G.freshFolder(G.resolveAll({ q: { path: process.env.STUDIO_QA_OUT, role: 'Output folder', kind: 'dir' } }).q, 'Studio QA');
const log = [], ok = m => log.push(m), mk = n => { const d = path.join(QA, n); fs.mkdirSync(d); return d; };
const shaFile = f => G.sha(fs.readFileSync(f)), CLI = path.join(STUDIO, 'studio.js');
const run = (args, cwd) => cp.spawnSync(process.execPath, args, { encoding: 'utf8', cwd, windowsHide: true, timeout: 600000 });

// ---------- synthetic project generators (new project: 480x272 still, 25 fps, 50 frames, 22.05 kHz) ----------
function wav(file, { rate = 22050, seconds = 2, channels = 1, amp }) {
  const n = Math.round(rate * seconds), b = Buffer.alloc(44 + n * 2 * channels);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2 * channels, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2 * channels, 28); b.writeUInt16LE(2 * channels, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2 * channels, 40);
  for (let i = 0; i < n; i++) { const t = i / rate, v = Math.round(amp(t) * 20000 * Math.sin(2 * Math.PI * 196 * t)); for (let c = 0; c < channels; c++) b.writeInt16LE(v, 44 + (i * channels + c) * 2); }
  fs.writeFileSync(file, b, { flag: 'wx' });
}
function textGrid(file, xmax, phones) {
  const iv = phones.map(([a, z, t], i) => `        intervals [${i + 1}]:\n            xmin = ${a}\n            xmax = ${z}\n            text = "${t}"`).join('\n');
  fs.writeFileSync(file, `File type = "ooTextFile"\nObject class = "TextGrid"\n\nxmin = 0\nxmax = ${xmax}\ntiers? <exists>\nsize = 1\nitem []:\n    item [1]:\n        class = "IntervalTier"\n        name = "phones"\n        xmin = 0\n        xmax = ${xmax}\n        intervals: size = ${phones.length}\n${iv}\n`, { flag: 'wx' });
}
function still(file, W, H, line) {
  const rgb = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 3, face = ((x - 240) / 120) ** 2 + ((y - 140) / 125) ** 2 < 1;
    let r = 30 + (x >> 3), g = 60 + (y >> 2), bl = 110; if (face) { r = 222; g = 176; bl = 140; }
    if (face && (Math.hypot(x - 195, y - 105) < 9 || Math.hypot(x - 285, y - 105) < 9)) { r = 40; g = 30; bl = 30; }
    rgb[i] = r; rgb[i + 1] = g; rgb[i + 2] = bl; }
  for (const [x, y] of line) for (let dy = -2; dy <= 2; dy++) for (let dx = -4; dx <= 4; dx++) { const i = ((y + dy) * W + x + dx) * 3; rgb[i] = 150; rgb[i + 1] = 40; rgb[i + 2] = 50; }
  fs.writeFileSync(file, PNG.encodeRgb(W, H, rgb), { flag: 'wx' });
}
const P = {}; // project paths
test('setup: new synthetic project (not the shipped example)', () => {
  const d = mk('project');
  const line = Array.from({ length: 17 }, (_, i) => [184 + i * 7, 190 + Math.round(7 * Math.sin(Math.PI * i / 16))]);
  Object.assign(P, { dir: d, grid: path.join(d, 'new-shot.TextGrid'), wav: path.join(d, 'new-shot.wav'), flat: path.join(d, 'flat.wav'), stereo: path.join(d, 'stereo.wav'),
    image: path.join(d, 'new-singer.png'), geometry: path.join(d, 'geometry.json') });
  textGrid(P.grid, 2, [[0, 0.2, ''], [0.2, 0.36, 'M'], [0.36, 1.0, 'AA1'], [1.0, 1.12, 'L'], [1.12, 1.6, 'OW1'], [1.6, 1.72, 'P'], [1.72, 2, '']]);
  wav(P.wav, { amp: t => 0.15 + 0.85 * Math.abs(Math.sin(Math.PI * t * 1.5)) });
  wav(P.flat, { amp: () => 0.5 });
  wav(P.stereo, { channels: 2, amp: t => 0.2 + 0.8 * t / 2 });
  still(P.image, 480, 272, line);
  fs.writeFileSync(P.geometry, JSON.stringify({ image: 'new-singer.png', audio: 'new-shot.wav', line, drop: 14 }), { flag: 'wx' });
  P.hashes = Object.fromEntries(['grid', 'wav', 'flat', 'stereo', 'image', 'geometry'].map(k => [k, shaFile(P[k])]));
  P.exampleHashes = Object.fromEntries(fs.readdirSync(EX).map(f => [f, shaFile(path.join(EX, f))]));
  ok('new project: 480x272 still, 25 fps x 50 frames, 22.05 kHz mono, phones M AA L OW P');
});

let intakeR, dynR, pairR, partR;
test('intake -> dynamics -> sing-plan -> pair-frames on the new project', () => {
  const out = mk('outputs');
  intakeR = L.intake({ grid: P.grid, wav: P.wav, tier: 'phones', fps: 25, frames: 50, out });
  assert.deepEqual(intakeR.warnings, []); assert.equal(intakeR.audioBinding.sampleRate, 22050); assert.equal(intakeR.audioBinding.sampleFrames, 44100);
  const again = L.intake({ grid: P.grid, wav: P.wav, tier: 'phones', fps: 25, frames: 50, out });
  assert.notEqual(again.directory, intakeR.directory); assert.equal(shaFile(again.preview), shaFile(intakeR.preview));
  ok('intake: bound preview, no warnings, deterministic, every run a fresh folder');
  dynR = L.dynamics({ grid: P.grid, wav: P.wav, preview: intakeR.preview, start: 0, end: 49, amount: 0.8, mode: 'contrast', out });
  assert.ok(dynR.patch && dynR.changedFrames.length > 0 && !dynR.flatEnergy);
  for (const f of dynR.changedFrames) assert.ok((f >= 9 && f < 25) || (f >= 28 && f < 40), 'changed frame outside the AA/OW vowels: ' + f); // AA 0.36-1.0 s, OW 1.12-1.6 s at 25 fps
  ok('dynamics: ' + dynR.changedFrames.length + ' vowel frames changed (' + dynR.changedFrames[0] + '..' + dynR.changedFrames.at(-1) + ')');
  const sp = L.singPlan({ grid: P.grid, wav: P.wav, preview: intakeR.preview, patch: dynR.patch, geometry: P.geometry, image: P.image, out });
  const b = JSON.parse(fs.readFileSync(sp.baseline, 'utf8')), c = JSON.parse(fs.readFileSync(sp.candidate, 'utf8'));
  assert.equal(b.fps, 25); assert.equal(b.frames, 50); assert.equal(b.audio, P.wav.replace(/\//g, '\\')); assert.equal(b.lossless, true); assert.equal(b.keys.length, 50);
  assert.deepEqual(Object.keys(b).filter(k => !['image', 'audio', 'output', 'fps', 'frames', 'line', 'drop', 'cues', 'keys', 'video', 'at', 'lossless', 'strands', 'phrases', 'trackRegion'].includes(k)), []);
  assert.notDeepEqual(b.keys, c.keys); assert.match(b.output, /TEST - baseline\.mp4$/); assert.ok(!fs.existsSync(b.output));
  ok('sing-plan: baseline/candidate in the installed sing plan format (only its allowed fields), nothing rendered');
  pairR = L.pairFrames({ grid: P.grid, wav: P.wav, preview: intakeR.preview, patch: dynR.patch, geometry: P.geometry, image: P.image, first: 0, last: 49, out });
  const m = pairR.manifest; assert.equal(m.width, 480); assert.equal(m.height, 272); assert.equal(m.range.count, 50); assert.deepEqual(m.selectedButPixelIdentical, []);
  assert.deepEqual(m.changedFrames, dynR.changedFrames); assert.equal(fs.readdirSync(path.join(pairR.directory, 'original')).length, 50);
  ok('pair-frames: 50 pairs via installed sing_render CPU rig; changed frames = patched frames; outside-mouth pixels identical');
  partR = L.pairFrames({ grid: P.grid, wav: P.wav, preview: intakeR.preview, patch: dynR.patch, geometry: P.geometry, image: P.image, first: 10, last: 20, out });
  for (const q of partR.manifest.pairs) assert.equal(q.original.sha256, pairR.manifest.pairs[q.frame].original.sha256);
  ok('sub-range export 10..20 is byte-identical to the same frames of the full export');
});
test('honest limits: flat energy gives no patch; stereo refused by dynamics', () => {
  const out = mk('limits');
  const fi = L.intake({ grid: P.grid, wav: P.flat, tier: 'phones', fps: 25, frames: 50, out });
  const fd = L.dynamics({ grid: P.grid, wav: P.flat, preview: fi.preview, start: 0, end: 49, amount: 0.8, mode: 'contrast', out });
  assert.equal(fd.patch, null); assert.ok(fd.flatEnergy); assert.ok(!fs.existsSync(path.join(fd.directory, 'Vowel Dynamics Patch.json')));
  const si = L.intake({ grid: P.grid, wav: P.stereo, tier: 'phones', fps: 25, frames: 50, out });
  assert.throws(() => L.dynamics({ grid: P.grid, wav: P.stereo, preview: si.preview, start: 0, end: 49, amount: 0.8, mode: 'accent', out }));
  assert.throws(() => L.intake({ grid: P.grid, wav: P.wav, tier: 'phones', fps: 25, frames: 60, out }), 'frame count disagreeing with the WAV');
  ok('flat energy: report only, no patch; stereo WAV refused for dynamics (no silent downmix); wrong frame count refused');
});
test('path guard: prohibited literals refused with zero filesystem calls on them', () => {
  const bad = ['C:\\Users\\jason\\OneDrive\\a.wav', '\\\\server\\share\\a.wav', '\\\\?\\C:\\Users\\jason\\a.wav', 'E:\\a.wav', 'D:\\Users\\jason\\a.wav', 'C:\\Users\\jason\\a.wav:secret',
    'C:\\Users\\jason\\x\\..\\a.wav', 'C:\\Users\\jason\\x\\.\\a.wav', 'C:\\Users\\jason\\x.\\a.wav', 'C:\\Users\\jason\\x \\a.wav', 'C:\\Users\\jason\\CON\\a.wav', 'C:\\Users\\jason\\nul.wav', 'C:\\Users\\jason\\LONGNA~1\\a.wav',
    'C:\\Users\\jason\\AppData\\Local\\a.wav', 'C:\\Users\\jason\\.ssh\\a.wav', 'C:\\Users\\other\\a.wav', 'C:\\Windows\\a.wav', 'C:\\Users\\jason\\*.wav', 'C:\\Users\\jason\\a\x01.wav', 'relative\\a.wav', 'C:\\Users\\jason\\a.mp3', ' C:\\Users\\jason\\a.wav'];
  const names = ['readFileSync', 'statSync', 'lstatSync', 'existsSync', 'openSync', 'readdirSync', 'mkdtempSync', 'accessSync'], orig = {}, seen = [];
  for (const n of names) { orig[n] = fs[n]; fs[n] = function (p, ...r) { seen.push(String(p)); return orig[n].call(this, p, ...r); }; }
  const rp = fs.realpathSync.native; fs.realpathSync.native = (p, ...r) => { seen.push(String(p)); return rp(p, ...r); };
  try { for (const b of bad) { assert.throws(() => G.resolveAll({ w: { path: b, role: 'WAV', kind: 'file', ext: ['.wav'], limit: 1e6 } }), G.PathError, b);
      assert.throws(() => L.intake({ grid: P.grid, wav: b, tier: 'phones', fps: 25, frames: 50, out: QA })); } }
  finally { for (const n of names) fs[n] = orig[n]; fs.realpathSync.native = rp; }
  for (const b of bad) assert.ok(!seen.some(s => s.toLowerCase() === b.toLowerCase().replace(/\//g, '\\')), 'fs touched ' + b);
  assert.throws(() => G.resolveAll({ o: { path: 'C:\\Users\\jason\\api-programs\\offline-music-animator-v2', role: 'Output folder', kind: 'dir' } }), /installed programs/);
  ok(bad.length + ' prohibited paths refused before any filesystem call on them; installed program folders refused as output');
});
test('path guard: junctions refused (input and inside a pair folder)', () => {
  const real = mk('real'), via = path.join(QA, 'via'); fs.copyFileSync(P.wav, path.join(real, 'a.wav')); fs.symlinkSync(real, via, 'junction');
  assert.throws(() => G.resolveAll({ w: { path: path.join(via, 'a.wav'), role: 'WAV', kind: 'file', ext: ['.wav'], limit: 1e7 } }), /junction/);
  const t = path.join(QA, 'tamper-junction'); fs.cpSync(pairR.directory, t, { recursive: true }); fs.symlinkSync(real, path.join(t, 'original', 'link'), 'junction');
  assert.throws(() => L.pairVerify({ folder: t }), /Unexpected entry|Link/);
  ok('junction in an input path and junction inside a pair folder both refused');
});
test('pair-verify: genuine exports pass, forgeries fail (structure before any PNG read)', () => {
  assert.equal(L.pairVerify({ folder: pairR.directory }).verified, true);
  assert.equal(L.pairVerify({ folder: partR.directory }).verified, true);
  const sha = L.pairVerify({ folder: pairR.directory }).manifestSha256;
  assert.equal(L.pairVerify({ folder: pairR.directory, expect: sha }).expectMatched, true);
  const MAN = 'Pair Sequence Manifest.json', copy = n => { const d = path.join(QA, 'tamper-' + n); fs.cpSync(pairR.directory, d, { recursive: true }); return d; };
  const editManifest = (n, fn) => { const d = copy(n), f = path.join(d, MAN), m = JSON.parse(fs.readFileSync(f, 'utf8')); fn(m); fs.writeFileSync(f, JSON.stringify(m)); return d; };
  const pngReads = fnc => { const o = fs.readFileSync; let n = 0; fs.readFileSync = function (p, ...r) { if (/\.png$/i.test(String(p))) n++; return o.call(this, p, ...r); }; try { fnc(); } finally { fs.readFileSync = o; } return n; };
  const structural = { approved: m => { m.approved = true; }, traversal: m => { m.pairs[0].original.name = 'original/../x.png'; }, count: m => { m.range.count = 49; },
    diffPixels: m => { m.pairs[dynR.changedFrames[0]].diffPixels += 1; }, fps: m => { m.fps = 12; }, wav: m => { m.sources.wav.sha256 = 'f'.repeat(64); }, extraKey: m => { m.pairs[3].note = 'x'; } };
  // The manifest may not tell another story than the row file beside it.
  for (const [k, fn] of Object.entries({ 'row-control': m => { m.pairs[1].candidateControls[0] = .123; }, 'row-baseline': m => { m.pairs[1].baselineControls[1] = .456; } })) assert.throws(() => L.pairVerify({ folder: editManifest(k, fn) }), /sequence-rows.jsonl disagrees/, k);
  for (const [k, fn] of Object.entries(structural)) { const d = editManifest(k, fn); assert.equal(pngReads(() => assert.throws(() => L.pairVerify({ folder: d }))), 0, k); }
  const dup = copy('dupkey'); fs.writeFileSync(path.join(dup, MAN), fs.readFileSync(path.join(dup, MAN), 'utf8').replace('{', '{"kind":"x",'));
  assert.equal(pngReads(() => assert.throws(() => L.pairVerify({ folder: dup }), /duplicate/i)), 0);
  const flip = copy('pngbyte'), pf = path.join(flip, 'candidate', 'frame-000020.png'), pb = fs.readFileSync(pf); pb[pb.length - 20] ^= 1; fs.writeFileSync(pf, pb);
  assert.throws(() => L.pairVerify({ folder: flip }), /PNG bytes differ/);
  const extra = copy('extra'); fs.writeFileSync(path.join(extra, 'notes.txt'), 'x'); assert.throws(() => L.pairVerify({ folder: extra }), /extra/);
  const swap = copy('swap'); const vf = 'frame-' + String(dynR.changedFrames[0]).padStart(6, '0') + '.png'; fs.copyFileSync(path.join(swap, 'candidate', 'frame-000000.png'), path.join(swap, 'candidate', vf)); assert.notEqual(shaFile(path.join(swap, 'candidate', vf)), shaFile(path.join(pairR.directory, 'candidate', vf))); assert.throws(() => L.pairVerify({ folder: swap }), /Byte size|PNG bytes/);
  const side = copy('side'); fs.appendFileSync(path.join(side, 'candidate-plan.json'), ' '); assert.throws(() => L.pairVerify({ folder: side }), /Side file/);
  const ws = copy('whitespace'), wf = path.join(ws, MAN); fs.writeFileSync(wf, JSON.stringify(JSON.parse(fs.readFileSync(wf, 'utf8'))));
  assert.equal(L.pairVerify({ folder: ws }).verified, true); assert.throws(() => L.pairVerify({ folder: ws, expect: sha }), /--expect/);
  ok('pair-verify: full + sub-range pass; 8 manifest forgeries refused with 0 PNG reads; PNG byte flip, extra file, swapped frame, side-file edit refused; --expect binds the exact export');
});
test('bounded resources and failure records', () => {
  const out = mk('bounds'), base = { grid: P.grid, wav: P.wav, preview: intakeR.preview, patch: dynR.patch, geometry: P.geometry, image: P.image, out };
  assert.throws(() => L.pairFrames({ ...base, first: 0, last: 49 }, { budget: { maxPairs: 5 } }), /Over budget/); assert.deepEqual(fs.readdirSync(out), []);
  assert.throws(() => L.pairFrames({ ...base, first: 0, last: 50 }), /Range/); assert.throws(() => L.pairFrames({ ...base, first: 5, last: 5 }), /Range/); assert.deepEqual(fs.readdirSync(out), []);
  assert.throws(() => L.pairFrames({ ...base, first: 0, last: 49 }, { stopAfterPairs: 3 }), /Injected test failure/);
  const [d] = fs.readdirSync(out), inc = JSON.parse(fs.readFileSync(path.join(out, d, 'INCOMPLETE - NOT FOR USE.json'), 'utf8'));
  assert.equal(inc.complete, false); assert.equal(inc.recordedPairs, 3); assert.equal(fs.readdirSync(path.join(out, d, 'original')).length, 3); assert.ok(!fs.existsSync(path.join(out, d, 'Pair Sequence Manifest.json')));
  assert.throws(() => L.pairVerify({ folder: path.join(out, d) }));
  ok('over-budget and bad ranges refused before any folder is made; injected failure keeps 3 partial pairs labelled INCOMPLETE, no manifest, and pair-verify refuses it');
});
test('written camera and focus directions (example reproduces tested plans; new recipe compiles; bad input refused)', async () => {
  const Gr = require('../lib/graphics'), GX = path.join(STUDIO, 'examples', 'synthetic-graphics'), out = mk('graphics'), gd = mk('graphics-project');
  const src = path.join(GX, 'synthetic-all-props-motion.json'), cam = await Gr.cameraDirection({ source: src, directions: path.join(GX, 'synthetic-camera-directions.txt'), out });
  assert.equal(cam.canonicalPlanSha256, 'f93e0d14abdcb1e9a9ef99c4a2165295cf4619e280b3f0ac4b2630d95d31c28e'); // regression only: the earlier tested camera plan
  const foc = await Gr.focusDirection({ source: src, camera: cam.plan, directions: path.join(GX, 'synthetic-focus-directions.txt'), out });
  assert.equal(foc.canonicalFocusPlanSha256, '5e18422e9032d6f51b3a53dbaf5dca6325e1cd690d25e1a23c477af4c55eea62');
  ok('example recipe: camera and focus plans byte-identical to the earlier tested Camera/Focus Direction plans');
  const j = JSON.parse(fs.readFileSync(src, 'utf8')), Ls = j.project.scene.layers; // new recipe: 4 layers (1 hidden), new layout, 30 fps x 36 frames
  j.project.scene.layers = [Ls[2], Ls[5], Ls[7], Ls[0]].map((l, i) => ({ ...l, id: 'band-' + i, visible: i !== 3, motif: { ...l.motif, x: [120, 320, 520, 320][i], y: [180, 150, 200, 120][i], size: 110, seed: 40 + i } }));
  j.motion = { ...j.motion, fps: 30, totalFrames: 36, seed: 77 };
  const nsrc = path.join(gd, 'new-band-motion.json'), ncam = path.join(gd, 'camera.txt'), nfoc = path.join(gd, 'focus.txt'), bad = path.join(gd, 'bad.txt'), hid = path.join(gd, 'hidden.txt'), dup = path.join(gd, 'dup.json');
  fs.writeFileSync(nsrc, JSON.stringify(j), { flag: 'wx' });
  const camText = 'pivot x 320 y 170 px; before neutral; after hold\nlayer band-0 depth 1\nlayer band-1 depth 0.5\nlayer band-2 depth 0.2\nat frame 3 pan x 0 y 0 px zoom 1 roll 0 deg ease smoothstep\nat 0.6 seconds pan x 8 y -5 px zoom 0.9 roll 4 deg ease linear\nat frame 33 pan x -6 y 3 px zoom 0.95 roll -3 deg ease hold';
  fs.writeFileSync(ncam, camText, { flag: 'wx' }); fs.writeFileSync(bad, camText.replace('pan x 8 y -5', 'pan x 400 y -5'), { flag: 'wx' }); fs.writeFileSync(hid, camText.replace('layer band-2', 'layer band-3'), { flag: 'wx' });
  fs.writeFileSync(nfoc, 'before off; after hold\nlayer band-0 depth 0.2\nlayer band-1 depth 0.6\nlayer band-2 depth 0.95\nat frame 5 focus 0.5 band 0.1 near blur 5 px far blur 7 px ease linear\nat 1 seconds focus 0.9 band 0.05 near blur 6 px far blur 3 px ease hold', { flag: 'wx' });
  fs.writeFileSync(dup, fs.readFileSync(nsrc, 'utf8').replace('{', '{"approved":false,'), { flag: 'wx' });
  const before = [nsrc, ncam, nfoc].map(shaFile);
  const c2 = await Gr.cameraDirection({ source: nsrc, directions: ncam, out }); assert.equal(c2.framesValidated, 36); assert.ok(c2.changedFrames > 0);
  const rc = JSON.parse(fs.readFileSync(path.join(c2.directory, 'Camera Direction Receipt.json'), 'utf8')); assert.equal(rc.approved, false); assert.equal(rc.rendered, false);
  const f2 = await Gr.focusDirection({ source: nsrc, camera: c2.plan, directions: nfoc, out }); assert.match(f2.canonicalFocusPlanSha256, /^[0-9a-f]{64}$/);
  await assert.rejects(Gr.cameraDirection({ source: nsrc, directions: bad, out }), /pan x must be within/);
  await assert.rejects(Gr.cameraDirection({ source: nsrc, directions: hid, out }), /not in visibleIds/);
  await assert.rejects(Gr.cameraDirection({ source: dup, directions: ncam, out }), /duplicate/i);
  const loose = path.join(gd, 'loose-camera.json'); fs.writeFileSync(loose, JSON.stringify(JSON.parse(fs.readFileSync(c2.plan, 'utf8')), null, 1), { flag: 'wx' });
  await assert.rejects(Gr.focusDirection({ source: nsrc, camera: loose, directions: nfoc, out }), /exact canonical plan/);
  await assert.rejects(Gr.focusDirection({ source: nsrc, camera: cam.plan, directions: nfoc, out }));
  await assert.rejects(Gr.cameraDirection({ source: nsrc, directions: nsrc, out }), /expected \.txt/);
  assert.deepEqual([nsrc, ncam, nfoc].map(shaFile), before);
  // gpt-camera with a fake GPT: first reply off-stage (rejected, retried with the error), second compiles
  const brief = path.join(gd, 'mood.txt'); fs.writeFileSync(brief, 'Dreamy, slow drift toward the guitar.', { flag: 'wx' });
  const prompts = [], replies = ['Sure!\n```\n' + camText.replace('pan x 8 y -5', 'pan x 400 y -5') + '\n```', camText];
  const fake = async a => { prompts.push(fs.readFileSync(a.brief, 'utf8')); fs.writeFileSync(a.output, replies[prompts.length - 1], { flag: 'wx' }); };
  const g = await Gr.gptCamera({ source: nsrc, brief, out }, { direction: fake });
  assert.equal(g.attempts, 2); assert.equal(g.framesValidated, 36); assert.match(prompts[0], /band-0 band-1 band-2/); assert.doesNotMatch(prompts[0], /band-3/); assert.match(prompts[1], /pan x must be within/);
  assert.ok(Buffer.byteLength(prompts[1]) <= 3000, 'prompt fits direction.js 3000-byte cap');
  await assert.rejects(Gr.gptCamera({ source: nsrc, brief, out }, { direction: async a => fs.writeFileSync(a.output, 'no idea', { flag: 'wx' }) }), /rejected twice/);
  ok('gpt-camera (fake GPT): bad reply retried with the error, second reply compiled; two bad replies refused');
  ok('new recipe (3 visible + 1 hidden layer, 30 fps x 36 frames): camera plan with ' + c2.changedFrames + ' moving frames and focus plan compiled; out-of-range pan, hidden layer, duplicate keys, non-canonical or wrong camera plan and wrong file type refused; inputs unchanged');
});
test('CLI, music-video.js hook and code integrity', () => {
  let r = run([CLI, '--help']); assert.equal(r.status, 0); for (const c of ['intake', 'dynamics', 'sing-plan', 'pair-frames', 'pair-verify', 'camera-direction', 'focus-direction', 'gpt-camera', 'features', 'player']) assert.match(r.stdout, new RegExp('  ' + c + ' '));
  r = run([CLI, 'pair-frames', '--help']); assert.equal(r.status, 0); assert.match(r.stdout, /--first F --last F/);
  r = run([CLI, 'intake', '--grid', P.grid, '--bogus', 'x']); assert.equal(r.status, 2); assert.match(r.stderr, /Unknown or repeated option --bogus/);
  r = run([CLI, 'intake', '--grid', P.grid]); assert.equal(r.status, 2); assert.match(r.stderr, /Missing required/);
  r = run([CLI, 'features']); assert.equal(r.status, 0); assert.match(r.stdout, /usable +vowel-dynamics/); assert.match(r.stdout, /not-integrated +depth-focus-frames/);
  r = run([CLI, 'pair-verify', '--folder', pairR.directory]); assert.equal(r.status, 0); assert.equal(JSON.parse(r.stdout).verified, true);
  const app = mk('hooked-app'), kit = path.join(STUDIO, '..', 'build', 'hook.js');
  const original = 'C:\\Users\\jason\\api-programs\\offline-music-animator-v2\\music-video.js';
  let hooked = fs.readFileSync(path.join(STUDIO, '..', 'music-video.js')); if (fs.existsSync(kit) && fs.existsSync(original)) hooked = require(kit).hook(fs.readFileSync(original)); // the repository copy is already hooked
  if (hooked) {
    fs.writeFileSync(path.join(app, 'music-video.js'), hooked, { flag: 'wx' }); fs.cpSync(STUDIO, path.join(app, 'studio'), { recursive: true });
    const mv = path.join(app, 'music-video.js'); r = run([mv, '--help']); assert.equal(r.status, 0); assert.match(r.stdout, /\n  shotlist .*\n  studio  /); assert.match(r.stdout, /\n  sing  /);
    r = run([mv, 'studio', '--help']); assert.equal(r.status, 0); assert.match(r.stdout, /Moon Video Lab Studio/);
    r = run([mv, 'studio', 'pair-verify', '--folder', pairR.directory]); assert.equal(r.status, 0);
    r = run([mv, 'nope']); assert.equal(r.status, 1); assert.match(r.stderr, /Unknown command: nope/);
    const tm = path.join(app, 'studio', 'vendor', 'lipsync', 'vocal-dynamics.js'); fs.appendFileSync(tm, '\n');
    r = run([mv, 'studio', 'pair-verify', '--folder', pairR.directory]); assert.equal(r.status, 2); assert.match(r.stderr, /Studio integrity: vendor\/lipsync\/vocal-dynamics.js differs/);
    const t2 = mk('extra-code'); fs.cpSync(STUDIO, t2, { recursive: true }); fs.writeFileSync(path.join(t2, 'lib', 'sneaky.js'), '');
    r = run([path.join(t2, 'studio.js'), 'pair-verify', '--folder', pairR.directory]); assert.equal(r.status, 2); assert.match(r.stderr, /unlisted code file/);
    ok('hooked copy of the installed music-video.js: help lists studio, studio --help and pair-verify work through the dispatcher, other commands unchanged; edited or extra studio code refused');
  } else ok('SKIPPED hook check: installed music-video.js not present here');
  ok('CLI: --help per command, unknown/missing options refused (exit 2), features lists honest statuses');
});
test('player (headless Edge, muted, no network) and studio home', async t => {
  let pw = null; try { pw = require(process.env.STUDIO_PLAYWRIGHT || 'playwright'); } catch { }
  const edge = process.env.STUDIO_EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  if (!pw || !fs.existsSync(edge)) { ok('SKIPPED player checks: playwright or Edge not available'); t.skip('no playwright/Edge'); return; }
  const browser = await pw.chromium.launch({ headless: true, executablePath: edge, args: ['--disable-gpu', '--mute-audio'] });
  const external = [], errors = [];
  try {
    const ctx = await browser.newContext(); await ctx.route(/^https?:\/\//, r => { external.push(r.request().url()); r.abort(); });
    const page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(pathToFileURL(path.join(STUDIO, 'index.html')).href);
    assert.equal(await page.locator('#rows tr').count(), require('../registry').features.length);
    await page.goto(pathToFileURL(path.join(STUDIO, 'player', 'index.html')).href);
    const $ = s => page.locator('#' + s), txt = s => $(s).textContent(), wait = (id, s) => page.waitForFunction(([i, v]) => document.getElementById(i).textContent.includes(v), [id, s], { timeout: 120000 });
    await $('expect').fill('a'.repeat(64)); await $('folder').setInputFiles(pairR.directory); await wait('status', 'Folder rejected: Manifest SHA-256 differs');
    await $('expect').fill(''); await $('folder').setInputFiles(partR.directory); await wait('status', 'Folder rejected: The player needs a full-length export');
    const K = 'C:/Users/jason/Documents/Codex/Local Animator Improvement - 2026-12-13/Moon Vocal Dynamics Frame Sequence - TEST/Vocal Dynamics Frames TEST - K1F2pz';
    if (fs.existsSync(K)) { await $('folder').setInputFiles(K); await wait('status', 'Verified 72 paired frames and 144 PNG files'); ok('player accepts the earlier 72-pair Vowel Dynamics TEST export (no pins needed)'); }
    const sha = L.pairVerify({ folder: pairR.directory }).manifestSha256;
    await $('expect').fill(sha); await $('folder').setInputFiles(pairR.directory); await wait('status', 'Verified 50 paired frames and 100 PNG files');
    assert.match(await txt('identity'), /matches the value you entered/); assert.match(await txt('identity'), /50 frames at 25 fps · 480×272/);
    await $('wav').setInputFiles(P.flat); await wait('audioStatus', 'Audio rejected: WAV SHA-256 does not match');
    await $('wav').setInputFiles(P.wav); await wait('audioStatus', 'Requested 0, clock frame 0'); await wait('display', 'Displayed exact frame 0');
    let wrong = [];
    for (let f = 0; f < 50; f++) { await page.evaluate(v => { const s = document.getElementById('scrub'); s.value = v; s.dispatchEvent(new Event('input')); }, f);
      await wait('display', 'Displayed exact frame ' + f + ' '); if (!(await txt('audioStatus')).includes('Requested ' + f + ', clock frame ' + f + '.')) wrong.push(f); }
    assert.deepEqual(wrong, []); ok('player seek sweep: all 50 frames at 25 fps land exactly (fixed cue-playback seekFrame)');
    const ch = dynR.changedFrames[0]; await $('changed').selectOption(String(ch)); await wait('display', 'Displayed exact frame ' + ch + ' · changed');
    await $('reset').click(); await wait('display', 'Displayed exact frame 0 ');
    await $('play').click(); await wait('audioStatus', 'End of audio'); await wait('display', 'Displayed exact frame 49 ');
    ok('player: wrong expect, partial export, wrong WAV refused; plays the bound WAV muted to the last frame; jump to changed frame works');
    assert.deepEqual(errors, []); assert.deepEqual(external, []); ok('no page errors, no network requests (home page and player)');
  } finally { await browser.close(); }
});
test('inputs and shipped examples unchanged; receipt', () => {
  for (const k of Object.keys(P.hashes)) assert.equal(shaFile(P[k]), P.hashes[k], k);
  for (const [f, h] of Object.entries(P.exampleHashes)) assert.equal(shaFile(path.join(EX, f)), h, f);
  ok('all project inputs and shipped examples byte-identical after every command');
  fs.writeFileSync(path.join(QA, 'Studio QA Result.json'), JSON.stringify({ passed: true, checks: log.length, node: process.version, log }, null, 2) + '\n', { flag: 'wx' });
  console.log('Studio QA folder: ' + QA);
});
