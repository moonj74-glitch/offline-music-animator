'use strict';
// Moon Video Lab Studio lip-sync player source: generalised from Moon Vocal Lip-Sync Player - TEST (vocal-pair-source.js 9be01e4a...).
// The two hard-coded sample sets are gone. Any complete pair folder is accepted only if it passes the shared PairManifest rules,
// every PNG's bytes and decoded pixels, recomputed differences and the outside-mouth check; its identity is its manifest SHA-256,
// optionally matched against an expected value the user typed. The WAV is accepted only if it is the one bound in the manifest.
// Everything is read from user-picked local File objects; nothing is fetched or uploaded.
(function (root) {
  const PM = PairManifest, need = (x, m) => { if (!x) throw Error(m); }, eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), stale = () => Error('Selection changed; verification canceled');
  const hex = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
  const valid = g => { if (g && !g()) throw stale(); }, dec = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const TOKENS = new WeakMap(), MAX_FILES = 2 * PM.LIMITS.maxPairs + 6, MAX_PNG = 16 * 1048576, MAX_TOTAL = 2_000_000_000, MAX_WAV = 128 * 1048576;

  function fileSet(list) {
    const files = Array.from(list || []); need(files.length > 0 && files.length <= MAX_FILES, 'Select exactly the one completed pair folder (not loose files)');
    const map = new Map(); let rootName = null;
    for (const f of files) {
      need(f instanceof File && typeof f.webkitRelativePath === 'string', 'Expected a local folder-picker selection');
      const p = f.webkitRelativePath.split('/'); need(p.length === 2 || p.length === 3, 'Unexpected nested folders');
      need(/^[A-Za-z0-9 ._-]{1,120}$/.test(p[0]) && p.slice(1).every(x => x && x !== '.' && x !== '..'), 'Unsafe relative name');
      if (rootName === null) rootName = p[0]; need(rootName === p[0], 'Choose exactly one folder');
      const key = p.slice(1).join('/'); need(PM.NAMES.includes(key) || PM.SIDE.includes(key) || /^(original|candidate)\/frame-[0-9]{6}\.png$/.test(key), 'Unexpected member ' + key);
      need(!map.has(key), 'Duplicate member ' + key); map.set(key, f);
    }
    return { map, rootName };
  }
  const pngHeader = (buf, W, H) => { const b = new Uint8Array(buf), v = new DataView(buf);
    need(b.length >= 33 && [137, 80, 78, 71, 13, 10, 26, 10].every((x, i) => b[i] === x) && String.fromCharCode(...b.slice(12, 16)) === 'IHDR' && v.getUint32(16) === W && v.getUint32(20) === H && b[24] === 8 && b[25] === 2 && b[28] === 0, 'Expected an opaque RGB8 ' + W + 'x' + H + ' PNG'); };
  async function checkedBytes(file, desc, dims, guard) {
    need(file && file.size === desc.bytes && file.size <= MAX_PNG, 'Missing file or byte size differs: ' + desc.name);
    const buf = await file.arrayBuffer(); valid(guard); need(buf.byteLength === desc.bytes && await hex(buf) === desc.sha256, 'PNG SHA-256 mismatch: ' + desc.name); pngHeader(buf, dims.W, dims.H); return buf;
  }
  const bitmap = buf => createImageBitmap(new Blob([buf], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  async function decodeBgr(buf, canvas, dims, guard) {
    const bmp = await bitmap(buf); try { valid(guard); need(bmp.width === dims.W && bmp.height === dims.H, 'Decoded dimensions differ');
      const g = canvas.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'copy'; g.drawImage(bmp, 0, 0);
      const rgba = g.getImageData(0, 0, dims.W, dims.H).data, bgr = new Uint8Array(dims.W * dims.H * 3);
      for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) { need(rgba[i + 3] === 255, 'Decoded image is not opaque'); bgr[j] = rgba[i + 2]; bgr[j + 1] = rgba[i + 1]; bgr[j + 2] = rgba[i]; }
      return bgr; } finally { bmp.close(); } }

  async function verifyFolder(files, expect, progress = () => {}, guard = () => true) {
    need(expect === '' || PM.H64.test(expect), 'Expected manifest SHA-256 must be 64 lowercase hex characters (or left empty)');
    const { map, rootName } = fileSet(files), names = PM.NAMES.filter(n => map.has(n)); need(names.length === 1, 'Exactly one pair manifest expected in the folder');
    const mf = map.get(names[0]); need(mf.size > 0 && mf.size <= PM.LIMITS.maxManifest, 'Pair manifest oversized');
    const mb = await mf.arrayBuffer(); valid(guard); const mh = await hex(mb); if (expect) need(mh === expect, 'Manifest SHA-256 differs from the expected value you entered');
    const m = PM.check(BoundCuePatch.parseJSON(dec.decode(mb)), VocalWav); // duplicate keys refused; all structure checked before any PNG is read
    need(m.range.first === 0 && m.range.last === m.totalFrames - 1, 'The player needs a full-length export (frame 0 to the last frame) so the whole WAV lines up; verify partial exports with studio pair-verify');
    need(m.totalBytes <= MAX_TOTAL, 'Export larger than the player limit (2 GB); use studio pair-verify');
    const expected = PM.members(m, names[0]); need(map.size === expected.length && expected.every(k => map.has(k)), 'Missing, extra or renamed files in the selected folder');
    for (const s of PM.SIDE) { const b = await map.get(s).arrayBuffer(); valid(guard); if (m.sideFiles) need(await hex(b) === m.sideFiles[s], 'Export side file changed: ' + s);
      if (s === 'sequence-rows.jsonl') PM.rowsAgree(dec.decode(b), m); }
    const dims = { W: m.width, H: m.height }, canvas = document.createElement('canvas'); canvas.width = dims.W; canvas.height = dims.H; let ref = null; const changed = [];
    try {
      for (const p of m.pairs) {
        valid(guard); const ob = await checkedBytes(map.get(p.original.name), p.original, dims, guard), cb = await checkedBytes(map.get(p.candidate.name), p.candidate, dims, guard);
        const a = await decodeBgr(ob, canvas, dims, guard), b = await decodeBgr(cb, canvas, dims, guard);
        need(await hex(a) === p.rawBaselineSha256, 'Decoded original pixels differ from the recorded hash at frame ' + p.frame);
        need(await hex(b) === p.rawCandidateSha256, 'Decoded candidate pixels differ from the recorded hash at frame ' + p.frame);
        if (!ref) ref = a;
        const d = PM.diff(a, b); need(d.diffPixels === p.diffPixels && d.maxAbsDiff === p.maxAbsDiff, 'Independent pixel difference differs at frame ' + p.frame);
        need(PM.outsideSame(a, ref, dims.W, m.mouthRect) && PM.outsideSame(b, ref, dims.W, m.mouthRect), 'Pixels outside the mouth changed at frame ' + p.frame);
        if (d.diffPixels) changed.push(p.frame); progress(p.index + 1, m.pairs.length);
      }
    } finally { canvas.width = canvas.height = 0; }
    need(eq(changed, m.changedFrames), 'Changed frames differ from the manifest'); valid(guard);
    const token = Object.freeze({ manifestSHA256: mh, manifestName: names[0], expectMatched: !!expect, rootName, kind: m.kind, fps: m.fps, totalFrames: m.totalFrames, width: dims.W, height: dims.H,
      changedFrames: changed, audioBinding: m.audioBinding, sources: m.sources, totalBytes: m.totalBytes, checkedPairs: m.pairs.length, checkedPngFiles: 2 * m.pairs.length,
      unchangedPairs: m.pairs.length - changed.length, approved: false, requiresReview: true, pairs: m.pairs, dims });
    TOKENS.set(token, map); return token;
  }
  async function verifyWav(file, token, guard = () => true) {
    need(TOKENS.has(token), 'Verify the pair folder first');
    need(file instanceof File && file.size > 0 && file.size <= MAX_WAV, 'Select one bounded local WAV file');
    const buf = await file.arrayBuffer(); valid(guard); const bytes = new Uint8Array(buf), h = await hex(buf);
    need(h === token.audioBinding.sha256, 'WAV SHA-256 does not match the WAV bound in this export\'s manifest');
    const info = VocalWav.checkBinding(token.audioBinding, bytes, h, token.fps, token.totalFrames); // RIFF/PCM parse; sample count vs frames
    return Object.freeze({ sha256: h, info, blob: new Blob([buf], { type: 'audio/wav' }) });
  }
  async function loadPair(token, frame, guard = () => true) {
    need(TOKENS.has(token), 'Unverified pair set'); const p = token.pairs[frame]; need(p && p.frame === frame, 'Frame outside the verified range');
    const map = TOKENS.get(token), d = token.dims; let a = null, b = null;
    try { a = await bitmap(await checkedBytes(map.get(p.original.name), p.original, d, guard)); valid(guard); b = await bitmap(await checkedBytes(map.get(p.candidate.name), p.candidate, d, guard)); valid(guard);
      need(a.width === d.W && a.height === d.H && b.width === d.W && b.height === d.H, 'Playback decode dimensions changed'); return { a, b, row: p, close() { a.close(); b.close(); } };
    } catch (e) { a?.close(); b?.close(); throw e; }
  }
  root.StudioPairSource = Object.freeze({ verifyFolder, verifyWav, loadPair });
})(window);
