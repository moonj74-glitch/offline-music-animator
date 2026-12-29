#!/usr/bin/env node
'use strict';
// A silent, unapproved MP4 of a finished picture sequence, to look at the motion. One picture is one movie frame: nothing is redrawn, resized, repeated or re-timed.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { spawnSync } = require('node:child_process');
const S = require('../Moon Still Character Workshop v2 - TEST/still-core'), C = require('./choreo-core'), { check, entry, DONE, MAX_BYTES } = require('./render-choreo');
const G = require('../../studio/lib/guard'), PNG = require('../../studio/lib/png');
const BIN = 'C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin', CHECKER = path.join(__dirname, '../../movie_check.py');
const MOVIE = 'UNAPPROVED silent preview TEST.mp4', RECEIPT = 'Preview Receipt TEST.json', CRF = 12;
// In average colour levels of 255: how far a movie frame may be off its picture, and how much two pictures must differ before a movie can show which is which.
const MAX_DIFFERENCE = 3, TELLING = .1;
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), need = (q, m) => { if (!q) throw Error(m); }, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const list = a => JSON.stringify([...a].sort());

function tool(exe, args, input, maxBuffer = 1e6) {
  const r = spawnSync(exe, args, { input, maxBuffer, windowsHide: true, timeout: 600000 });
  need(!r.error && r.status === 0 && !String(r.stderr).trim(), path.basename(exe) + ' failed: ' + (r.error?.message || String(r.stderr).trim().slice(-600) || r.signal || r.status));
  return r.stdout;
}

// The picture list must be, value for value, what the prepared folder and the picture files themselves say.
function readPictures(dir, input) {
  const done = C.compile(JSON.parse(input.recipe), sha(input.recipe), JSON.parse(input.plan)), { frames: count, fps } = input.report.clock, pictures = path.join(dir, 'frames');
  need(list(fs.readdirSync(dir)) === list([DONE, 'frames']), 'The picture folder is not finished, or holds something else');
  const file = (p, limit) => G.canonical(G.lexical(p, 'Picture file'), 'Picture file ' + path.basename(p), 'file', limit), raw = G.readStable(file(path.join(dir, DONE), 5000000)).bytes, m = JSON.parse(raw);
  const names = done.poses.map((_, f) => entry(done, fps, f).name); need(list(fs.readdirSync(pictures)) === list(names), 'There are missing or extra pictures');
  const files = names.map(n => file(path.join(pictures, n), 20000000)), totalBytes = files.reduce((a, x) => a + x.size, 0); need(totalBytes <= MAX_BYTES, 'The pictures are too large together');
  const frames = [], pngs = files.map((x, f) => { const { bytes, sha256 } = G.readStable(x); frames.push(entry(done, fps, f, bytes.length, sha256, frames[f - 1]));
    need(same(m?.frames?.[f], frames[f]), names[f] + ' is not the picture in the list'); const p = PNG.decode(bytes); need(p.width === S.W && p.height === S.H, names[f] + ' has the wrong size'); return bytes; });
  const distinct = new Set(frames.map(x => x.sha256)).size; need(distinct > 1, 'Every picture is the same');
  for (const [k, v] of Object.entries({ schemaVersion: 1, kind: 'moon-still-choreography-picture-sequence-test', approved: false, requiresReview: true, complete: true, movie: false,
    recipeSHA256: input.report.recipeSHA256, planSHA256: input.report.planSHA256, preparedReceiptSHA256: input.receipt, directions: input.report.directions, width: S.W, height: S.H,
    clock: { fps, frames: count, seconds: count / fps, rule: 'picture i is shown from i / fps to (i + 1) / fps' }, distinctPictures: distinct, totalBytes, segments: done.segments, transitions: done.transitions }))
    need(same(m[k], v), 'The picture list is wrong about ' + k);
  need(m.frames.length === count && Array.isArray(m.warnings) && same(m.warnings.slice(0, input.report.warnings.length), input.report.warnings), 'The picture list lost a frame or a warning');
  for (const j of m.seams.joints) need(!j.worstUncovered.count || m.warnings.some(w => w.startsWith(j.joint + ': ')), 'The picture list lost the gap warning for ' + j.joint);
  return { sha256: sha(raw), clock: m.clock, warnings: m.warnings, frames, pngs, distinct };
}

// Every decoded frame has to look like its own picture, and more so than like the picture before it where those two differ enough to tell.
function compare(movie, p) {
  const size = S.W * S.H * 3, px = tool(path.join(BIN, 'ffmpeg.exe'), ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', '-i', movie, '-f', 'rawvideo', '-pix_fmt', 'bgr24', 'pipe:1'], undefined, size * p.pngs.length + 1);
  need(px.length === size * p.pngs.length, 'The movie holds a different number of frames');
  const off = (a, o, pic) => { let n = 0; for (let i = 0; i < size; i++) n += Math.abs(a[o + i] - pic[i]); return n / size; };
  let before, close = 0, worst = { frame: 0, difference: 0 };
  p.pngs.forEach((b, f) => { const own = PNG.decode(b).bgr, d = off(px, f * size, own);
    need(d <= MAX_DIFFERENCE, 'Movie frame ' + f + ' does not look like its picture'); 
    if (before && off(own, 0, before) >= TELLING) need(off(px, f * size, before) > d, 'Movie frame ' + f + ' looks like the picture before it'); else if (before && !p.frames[f].sameAsPrevious) close++;
    if (d > worst.difference) worst = { frame: f, difference: d }; before = own; });
  return { framesCompared: p.pngs.length, unit: 'average colour levels of 255', worst, tooCloseToTheOneBeforeToTell: close };
}

async function preview(prepared, from, to) {
  const lex = [[prepared, 'Prepared folder'], [from, 'Picture folder'], [to, 'Output folder']].map(([p, role]) => G.lexical(p, role)), dest = lex[2];
  const at = G.resolveAll({ prep: { path: lex[0], role: 'Prepared folder', kind: 'dir' }, pics: { path: lex[1], role: 'Picture folder', kind: 'dir' }, parent: { path: path.dirname(dest), role: 'Output parent', kind: 'dir' } });
  for (const s of lex.slice(0, 2)) need((dest + '\\').toLowerCase().indexOf(s.toLowerCase() + '\\') !== 0, 'Choose an output folder outside the other two');
  const free = () => need(!fs.existsSync(dest), 'The output folder already exists'); free();
  const disk = fs.statfsSync(at.parent.path); need(disk.bavail * disk.bsize > 2 * MAX_BYTES, 'Not enough free disk space');
  const input = check(at.prep.path), p = readPictures(at.pics.path, input), { fps, frames: count, seconds } = p.clock;
  // Built aside; the movie and its receipt then appear together, in one rename. Windows never renames a folder over another folder.
  const stage = fs.mkdtempSync(path.join(at.parent.path, '.animator-TEST-')), part = path.join(stage, 'incomplete.mp4');
  try {
    tool(path.join(BIN, 'ffmpeg.exe'), ['-v', 'error', '-n', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', 'pipe:0', '-an', '-map_metadata', '-1', '-fps_mode', 'passthrough', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
      '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-threads', '4', '-preset', 'veryfast', '-crf', String(CRF), '-video_track_timescale', String(fps * 1000), '-movflags', '+faststart', part], Buffer.concat(p.pngs));
    // Size, rate, frame count, every timestamp, and no sound.
    tool('py', ['-B', CHECKER, part, path.join(BIN, 'ffprobe.exe'), String(count), String(fps), String(S.W), String(S.H), 'silent']);
    const look = compare(part, p), movie = fs.readFileSync(part); need(movie.length <= MAX_BYTES, 'The movie is too large');
    let hold = 1, longest = 1; for (const x of p.frames) { hold = x.sameAsPrevious ? hold + 1 : 1; longest = Math.max(longest, hold); }
    const again = check(at.prep.path), after = readPictures(at.pics.path, again); need(again.receipt === input.receipt && after.sha256 === p.sha256, 'The prepared folder or the pictures changed meanwhile');
    fs.writeFileSync(path.join(stage, RECEIPT), JSON.stringify({ schemaVersion: 1, kind: 'moon-still-choreography-silent-preview-test', approved: false, requiresReview: true, sound: false,
      recipeSHA256: input.report.recipeSHA256, planSHA256: input.report.planSHA256, preparedReceiptSHA256: input.receipt, pictureListSHA256: p.sha256, directions: input.report.directions,
      movie: { name: MOVIE, bytes: movie.length, sha256: sha(movie), codec: 'H.264 (libx264), yuv420p, crf ' + CRF, width: S.W, height: S.H, fps, frames: count, seconds },
      distinctPictures: p.distinct, longestHoldInFrames: longest, comparedWithPictures: look, underlapPixels: JSON.parse(input.recipe).report.underPixels || 0,
      codeSHA256: { 'preview-choreo.js': sha(fs.readFileSync(__filename)), 'movie_check.py': sha(fs.readFileSync(CHECKER)) }, warnings: p.warnings }, null, 2) + '\n', { flag: 'wx', flush: true });
    const fd = fs.openSync(part, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(part, path.join(stage, MOVIE)); free();
    for (let i = 0; ; i++) try { fs.renameSync(stage, dest); break; } catch (e) { if (i === 10 || fs.existsSync(dest)) throw e; await new Promise(r => setTimeout(r, 200)); } // a virus scan can hold a new file for a moment
    return { dest, count, fps, seconds, distinct: p.distinct, warnings: p.warnings };
  } finally { try { fs.rmSync(stage, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { console.warn('Check staging folder:', stage); } }
}

if (require.main === module) {
  const a = process.argv.slice(2);
  Promise.resolve().then(() => { need(a.length === 3, 'Usage: node preview-choreo.js PREPARED-FOLDER PICTURE-FOLDER NEW-FOLDER'); return preview(...a.map(x => path.resolve(x))); })
    .then(r => console.log(r.count + ' frames at ' + r.fps + ' fps, ' + r.seconds + ' seconds, ' + r.distinct + ' different pictures, no sound, in ' + r.dest + '\nUnapproved TEST, for looking at the motion only.\n' + r.warnings.map(w => 'WARNING: ' + w).join('\n')))
    .catch(e => { console.error('NO PREVIEW MADE: ' + e.message); process.exitCode = 1; });
}
module.exports = { preview };
