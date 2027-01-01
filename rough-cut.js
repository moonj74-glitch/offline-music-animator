#!/usr/bin/env node
'use strict';
// rough-cut: Shot List Maker JSON + a folder of stills/clips named by shot number + the song -> preview MP4.
// No hand-written mapping: files are matched by the shot number in their name ("S012 ...", "Shot 12", "012 ...").
// Camera moves come from each shot's motion_prompt. Missing shots hold the nearest still and are reported.
const fs = require('node:fs');
const path = require('node:path');
const adapter = require('./shotlist-offline-adapter.js');
const animator = require('./animator.js');

const IMAGE = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'], VIDEO = ['.mp4', '.mov', '.mkv', '.webm'];
const fail = m => { throw new Error(m); };

function shotNumber(name) {
  const base = path.parse(name).name;
  const m = /(?:^|[^a-z0-9])(?:shot|s)[\s_-]*0*(\d{1,3})(?!\d)/i.exec(base) || /^0*(\d{1,3})(?!\d)/.exec(base);
  return m ? Number(m[1]) : null;
}
// "S10a", "S10b"... are parts of one shot, shown in order; any other repeat of a shot number is an older/newer version.
function shotPart(name) {
  const base = path.parse(name).name;
  const m = /(?:^|[^a-z0-9])(?:shot|s)[\s_-]*0*\d{1,3}([a-z])(?![a-z])/i.exec(base) || /^0*\d{1,3}([a-z])(?![a-z])/i.exec(base);
  return m ? m[1].toLowerCase() : '';
}
function stillsFor(images) { // -> one file, or the ordered parts; the last file by name wins within a part
  const parts = new Map(); for (const f of images) parts.set(shotPart(path.basename(f)), f);
  return [...parts.keys()].filter(Boolean).length > 1 ? [...parts.entries()].filter(([k]) => k).sort().map(([, f]) => f) : [images.at(-1)];
}
function scanMedia(folder) {
  const found = new Map(); // shot -> { images: [], videos: [] }
  for (const name of fs.readdirSync(folder).sort()) {
    const ext = path.extname(name).toLowerCase(), n = shotNumber(name), full = path.join(folder, name);
    if (n === null || !(IMAGE.includes(ext) || VIDEO.includes(ext)) || !fs.statSync(full).isFile()) continue;
    if (!found.has(n)) found.set(n, { images: [], videos: [] });
    found.get(n)[IMAGE.includes(ext) ? 'images' : 'videos'].push(full);
  }
  return found;
}

const C = { x: 0.5, y: 0.5 }, mk = (zf, zt, pf = C, pt = C) => ({ zoom: { from: zf, to: zt }, pan: { from: pf, to: pt }, ease: 'smoothstep' });
// Pan values pick a spot inside the zoomed area (0 = left/top, 1 = right/bottom).
function move(shot, index) {
  // The motion prompt decides; the description is only a fallback when no move is written.
  const text = (shot.motion_prompt && shot.motion_prompt.trim() ? shot.motion_prompt : shot.description || '').toLowerCase();
  // Read it a phrase at a time: "no push" is not a push, and "at 50% brightness" is not the size of a move.
  const phrases = text.split(/[;,.\n](?!\d)|\s(?:as|while|but|then)\s/).map(p => p.trim()).filter(p => p && !/^(?:no|not|never|without|don'?t|do not)\b/.test(p));
  const still = /(?:locked|static|fixed|still)[\s-]*(?:off|down)?[\s-]*camera|camera\s+(?:is |stays |holds |remains )?(?:locked|static|fixed|still)(?:[\s-]*(?:off|down))?\s*(?:[;,.]|$)|(?:no|without) (?:any )?camera (?:move|motion)/.test(text);
  const m = still ? 'hold' : phrases.map(p => p.replace(/\b(?:no|without)\b.*$/, '')).join('; ');
  const size = phrases.find(p => /\d\s*%/.test(p) && (/pull|zoom|dolly|widen|\bpan\b|drift|float|tilt|crane|rise|descend|push|move|creep|scale/.test(p) || /^(?:by|about|to|over|at)?\s*\d+(?:\.\d+)?\s*%$/.test(p)));
  const pct = !still && size ? Number(/(\d+(?:\.\d+)?)\s*%/.exec(size)[1]) : null; // "8%" is 8% closer; "120%" is the finished size
  const amt = pct === null ? null : Math.min(Math.max(pct > 100 ? pct / 100 : 1 + pct / 100, 1.01), 2);
  if (still || shot.kind === 'title_card') return mk(1, 1);
  if (/pull[\s-]*(back|out)|zoom[\s-]*out|dolly[\s-]*out|widen/.test(m)) return mk(amt || 1.15, 1);
  if (/pan[\w\s]{0,12}left|drift[\w\s]{0,12}left/.test(m)) return mk(amt || 1.12, amt || 1.12, { x: 0.85, y: 0.5 }, { x: 0.15, y: 0.5 });
  if (/pan[\w\s]{0,12}right|drift[\w\s]{0,12}right/.test(m)) return mk(amt || 1.12, amt || 1.12, { x: 0.15, y: 0.5 }, { x: 0.85, y: 0.5 });
  if (/tilt[\w\s]{0,12}up|\brise\b|crane[\w\s]{0,6}up/.test(m)) return mk(amt || 1.12, amt || 1.12, { x: 0.5, y: 0.85 }, { x: 0.5, y: 0.15 });
  if (/tilt[\w\s]{0,12}down|crane[\w\s]{0,6}down|descend/.test(m)) return mk(amt || 1.12, amt || 1.12, { x: 0.5, y: 0.15 }, { x: 0.5, y: 0.85 });
  if (/push|zoom[\s-]*in|dolly[\s-]*in|move[\s-]*in|creep/.test(m)) return mk(1, amt || 1.15);
  if (/drift|float/.test(m)) return mk(amt || 1.06, amt || 1.06, { x: 0.4, y: 0.45 }, { x: 0.6, y: 0.55 });
  if (/\bhold\b|\bstatic\b|locked/.test(m)) return mk(1, amt || 1.03); // near-still, so it doesn't feel frozen
  // No stated move: gentle alternating push and pull so stills never sit dead.
  return index % 2 ? mk(1.08, 1) : mk(1, 1.08);
}

function build(exported, folder, opts) {
  if (!exported || !exported.shot_list || !Array.isArray(exported.shot_list.sections)) fail('Not a Shot List Maker JSON export (missing shot_list.sections)');
  const media = scanMedia(folder), shots = exported.shot_list.sections.flatMap(s => Array.isArray(s.shots) ? s.shots : []);
  if (!shots.length) fail('The shot list has no shots');
  const report = [], images = [], sequences = new Map(), cloned = JSON.parse(JSON.stringify(exported));
  const pick = n => media.get(n);
  const holds = new Map(), lastShown = new Map();
  const nearestStill = n => { // Prefer the previous shot only on a tie.
    const i = shots.findIndex(s => s.shot === n);
    for (let d = 1; d < shots.length; d++) for (const j of [i - d, i + d]) {
      const shot = shots[j]?.shot, images = pick(shot)?.images;
      if (images?.length) return { shot, file: stillsFor(images)[0] };
    }
    return null;
  };
  for (const s of cloned.shot_list.sections) for (const shot of s.shots || []) {
    const f = pick(shot.shot), wantsVideo = ['hero_motion', 'lip_sync'].includes(shot.kind);
    const seq = f && f.images.length ? stillsFor(f.images) : [];
    if (seq.length > 1 && !(wantsVideo && f.videos.length)) sequences.set(shot.shot, seq);
    else if (f && f.images.length + f.videos.length > 1) report.push(`Shot ${shot.shot}: several files found; using ${path.basename(wantsVideo && f.videos.length ? f.videos.at(-1) : (f.images.at(-1) || f.videos.at(-1)))} (last by name)`);
    if (f && f.videos.length && (wantsVideo || !f.images.length)) { images.push({ shot: shot.shot, video: f.videos.at(-1), end: 'freeze' }); continue; }
    if (wantsVideo) { report.push(`Shot ${shot.shot} (${shot.kind}): no clip yet; showing the still with a camera move as a stand-in`); shot.kind = 'still_with_moves'; }
    if (f && f.images.length) { images.push({ shot: shot.shot, image: seq[0] }); continue; }
    const near = nearestStill(shot.shot);
    if (!near) fail(`No usable images found in ${folder}. Name files by shot number, e.g. "S01.png", "Shot 2.jpg" or "003 forest.png".`);
    report.push(`Shot ${shot.shot}: no image yet; holding shot ${near.shot}'s still`);
    holds.set(shot.shot, near.shot);
    if (wantsVideo) shot.kind = 'still_with_moves';
    images.push({ shot: shot.shot, image: near.file });
  }
  const config = { width: opts.width, height: opts.height, fps: opts.fps, audio: opts.audio, output: opts.output, images };
  const manifest = adapter.convert(cloned, config, path.join(folder, 'rough-cut.json'), opts.manifest);
  const flat = cloned.shot_list.sections.flatMap(s => s.shots);
  manifest.segments = manifest.segments.flatMap((seg, i) => {
    if (!seg.image) return [seg];
    const id = flat[i].shot;
    if (holds.has(id)) seg.image = lastShown.get(holds.get(id)) || seg.image;
    const seq = sequences.get(id) || [seg.image], frames = Math.round(seg.duration * opts.fps), each = Math.floor(frames / seq.length);
    lastShown.set(id, each < 1 ? seg.image : seq.at(-1));
    if (each < 1) {
      report.push(`Shot ${flat[i].shot}: too short for ${seq.length} images; using ${path.basename(seg.image)}; skipped ${seq.slice(1).map(x => path.basename(x)).join(', ')}`);
      return [{ ...seg, ...move(flat[i], i) }];
    }
    if (seq.length > 1) report.push(`Shot ${flat[i].shot}: ${seq.length}-image sequence (${seq.map(x => path.basename(x)).join(', ')})`);
    return seq.map((image, k) => ({ ...seg, image, duration: (k === seq.length - 1 ? frames - each * k : each) / opts.fps, ...move(flat[i], i + k) }));
  });
  if (opts.encoder) manifest.encoder = opts.encoder;
  const plan = animator.validate(manifest, opts.manifest);
  return { manifest, report, songNotice: animator.songNotice(plan), matched: shots.filter(s => pick(s.shot)).length, total: shots.length };
}

function parse(argv) {
  const o = { size: '1280x720', fps: '30' }, known = ['shotlist', 'media', 'audio', 'output', 'size', 'fps', 'encoder'];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') { o.dryRun = true; continue; }
    const k = a.replace(/^--/, '');
    if (!a.startsWith('--') || !known.includes(k) || argv[i + 1] === undefined) fail(`Unknown or incomplete option ${a}; see --help`);
    o[k] = argv[++i];
  }
  for (const k of ['shotlist', 'media', 'audio', 'output']) if (!o[k]) fail(`Missing --${k}; see --help`);
  const sz = /^(\d{2,4})x(\d{2,4})$/.exec(o.size); if (!sz) fail('--size must look like 1280x720');
  if (o.encoder && !['libx264', 'h264_nvenc'].includes(o.encoder)) fail('--encoder must be libx264 or h264_nvenc');
  for (const k of ['shotlist', 'media', 'audio', 'output']) if (/onedrive/i.test(path.resolve(o[k]))) fail(`--${k} must not be in OneDrive`);
  const output = path.resolve(o.output); if (path.extname(output).toLowerCase() !== '.mp4') fail('--output must end in .mp4');
  const stem = output.slice(0, -4);
  return { ...o, width: Number(sz[1]), height: Number(sz[2]), fps: Number(o.fps), output, audio: path.resolve(o.audio), manifest: stem + ' - plan.json', reportFile: stem + ' - report.txt' };
}

function main(argv) {
  if (!argv.length || ['-h', '--help'].includes(argv[0])) {
    console.log(`Usage: node music-video.js rough-cut --shotlist "Shot List.json" --media FOLDER --audio SONG.wav --output NEW.mp4 [--size 1280x720] [--fps 30] [--encoder h264_nvenc] [--dry-run]
  Files in FOLDER are matched by shot number in their name: "S01.png", "Shot 2.jpg", "003 forest.png", "S12 clip.mp4".
  Camera moves come from each shot's motion_prompt (push in, pull back, pan/tilt left/right/up/down); stills without one get a gentle push or pull.
  Missing shots hold the nearest still; hero/lip-sync shots without a clip show their still. Everything is listed in "<output> - report.txt".
  Also writes "<output> - plan.json" (editable; re-render it with: node music-video.js render PLAN.json). Nothing is overwritten.`);
    return 0;
  }
  const o = parse(argv);
  const exported = JSON.parse(fs.readFileSync(path.resolve(o.shotlist), 'utf8'));
  const media = fs.realpathSync(path.resolve(o.media)); if (!fs.statSync(media).isDirectory()) fail('--media must be a folder');
  for (const f of [o.manifest, o.reportFile]) if (fs.existsSync(f)) fail(`${path.basename(f)} already exists; choose a new --output name`);
  const r = build(exported, media, o);
  const lines = [`Rough cut: ${path.basename(o.output)}`, `${r.matched} of ${r.total} shots have their own media.`, ...(r.report.length ? r.report : ['Every shot has its own media.'])];
  if (r.songNotice) lines.push(r.songNotice);
  console.log(lines.join('\n'));
  if (o.dryRun) { console.log('Dry run: nothing written.'); return 0; }
  fs.writeFileSync(o.manifest, JSON.stringify(r.manifest, null, 2) + '\n', { flag: 'wx' });
  fs.writeFileSync(o.reportFile, lines.join('\n') + '\n', { flag: 'wx' });
  return animator.main([o.manifest], { songAlreadyReported: true });
}
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (err) { console.error(`Error: ${err.message}`); process.exitCode = 1; }
}
module.exports = { build, move, shotNumber, shotPart, scanMedia, main };
