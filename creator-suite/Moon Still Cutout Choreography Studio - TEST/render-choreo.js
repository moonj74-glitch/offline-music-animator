#!/usr/bin/env node
'use strict';
// Numbered PNG pictures of a folder made by prepare-choreo.js. No movie, no sound. The Seam Review page does the drawing, unchanged.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { pathToFileURL } = require('node:url');
const S = require('../Moon Still Character Workshop v2 - TEST/still-core'), C = require('./choreo-core'), { prepare } = require('./prepare-choreo');
const G = require('../../studio/lib/guard'), PNG = require('../../studio/lib/png'), Lg = require('../../depth-focus-export/frame-ledger'), { launch } = require('../../depth-focus-export/focus-sequence'), { stageVideo } = require('../../stage-video');
const SUITE = path.join(__dirname, '..'), SEAM = 'Moon Still Choreography Seam Review - TEST';
const CODE = ['Motion Studio - TEST/motion-core.js', 'Moon Still Character Workshop v2 - TEST/still-core.js', 'Moon Still Character Workshop v2 - TEST/layer-partition.js',
  ...['choreo-core.js', 'prepare-choreo.js', 'render-choreo.js'].map(n => path.basename(__dirname) + '/' + n), ...['index.html', 'seam-shared.js', 'seam-timeline.js', 'ui.js'].map(n => SEAM + '/' + n)];
const BATCH = 240; // the most one shared frame ledger takes; a plan may hold 480
const MAX_BYTES = 300000000, FRAME_MS = 30000, RADIUS = 16, MARK = 'INCOMPLETE - NOT FOR USE.json', DONE = 'Picture Sequence Manifest TEST.json';
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), need = (q, m) => { if (!q) throw Error(m); }, json = o => JSON.stringify(o, null, 2) + '\n';
const code = () => Object.fromEntries(CODE.map(n => [n, sha(fs.readFileSync(path.join(SUITE, n)))]));
const timed = p => { let id; return Promise.race([p, new Promise((_, no) => { id = setTimeout(() => no(Error('The page took too long')), FRAME_MS); })]).finally(() => clearTimeout(id)); };

// The folder must be, byte for byte, what prepare-choreo.js makes from its own recipe and plan. That covers hashes, binding, order, pivots, poses and pictures.
function check(dir) {
  const read = (n, limit) => G.readStable(G.canonical(G.lexical(path.join(dir, n), 'Prepared file'), 'Prepared file ' + n, 'file', limit)).bytes;
  const recipe = read('recipe.json', 12000000), plan = read('plan.json', 64000), { files, report } = prepare(recipe, plan), names = Object.keys(files).sort();
  need(JSON.stringify(fs.readdirSync(dir).sort()) === JSON.stringify(names), 'The prepared folder has missing or extra files');
  for (const n of names) need(read(n, 12000000).equals(files[n]), n + ' is not what the recipe and plan produce. Prepare again.');
  return { recipe, plan, report, receipt: sha(files['Receipt.json']) };
}
// One line of the picture list. preview-choreo.js rebuilds it from the files and must get the same.
const entry = (done, fps, f, bytes, sha256, before) => ({ index: f, name: Lg.frameName(f), seconds: f / fps, action: done.segments.find(s => f >= s.start && f < s.end).action, pose: done.poses[f], bytes, sha256,
  artworkOutsideStage: done.bounds.framesOutside.includes(f), sameAsPrevious: before?.sha256 === sha256 });

async function render(from, to) {
  const src = G.lexical(from, 'Prepared folder'), dest = G.lexical(to, 'Output folder');
  const at = G.resolveAll({ src: { path: src, role: 'Prepared folder', kind: 'dir' }, parent: { path: path.dirname(dest), role: 'Output parent', kind: 'dir' } });
  need(dest.toLowerCase() !== src.toLowerCase() && !dest.toLowerCase().startsWith(src.toLowerCase() + '\\'), 'Choose an output folder outside the prepared one');
  const input = check(at.src.path), used = code(), { frames: count, fps } = input.report.clock, done = C.compile(JSON.parse(input.recipe), sha(input.recipe), JSON.parse(input.plan));
  const disk = fs.statfsSync(at.parent.path); need(disk.bavail * disk.bsize > 2 * MAX_BYTES, 'Not enough free disk space');
  fs.mkdirSync(dest); // fails if the name is taken
  const mark = path.join(dest, MARK), pictures = path.join(dest, 'frames'), frames = [], warnings = [...input.report.warnings], errors = [];
  let browser;
  try {
    fs.writeFileSync(mark, json({ complete: false, approved: false, planned: count }), { flag: 'wx' }); fs.mkdirSync(pictures);
    const l = await launch(); browser = l.browser; const page = await l.ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(SUITE, SEAM, 'index.html')).href);
    const seen = await timed(page.evaluate(async ([r, p, radius]) => {
      const u = q => Uint8Array.from(atob(q), z => z.charCodeAt(0)), t = window.choreo = await StillSeamReview.verify(u(r), u(p));
      return { ...t, seams: StillSeamReview.scan(t, [...t.joints], radius).joints.map(j => ({ joint: j.name, parent: j.parent, ...j.summary })) };
    }, [input.recipe.toString('base64'), input.plan.toString('base64'), RADIUS]));
    need(seen.recipeSHA256 === input.report.recipeSHA256 && seen.planSHA256 === input.report.planSHA256 && seen.frames === count && seen.fps === fps, 'The page and the prepared folder disagree');
    const byPose = new Map(); let ledger, start = 0, size = 0, totalBytes = 0;
    for (let f = 0; f < count; f++) {
      if (f === start + size) { // next batch: what is left of the one size budget, and never a last batch of a single frame
        if (ledger) ledger.seal();
        const left = count - f; start = f; size = left === BATCH + 1 ? BATCH - 1 : Math.min(BATCH, left);
        ledger = Lg.createLedger({ width: S.W, height: S.H, totalFrames: size, fps, maxBytes: MAX_BYTES - totalBytes });
      }
      const got = await timed(page.evaluate(f => StillSeamReview.render(window.choreo, f), f)); need(got.frame === f, 'Wrong frame came back');
      const png = Buffer.from(got.data, 'base64'); PNG.decode(png); // a full decode, and refuses any see-through pixel
      const e = ledger.record(f - start, png, 255, 255), name = Lg.frameName(f), pose = done.poses[f], key = JSON.stringify(pose);
      need(!byPose.has(key) || byPose.get(key) === e.sha256, 'Frame ' + f + ': the same pose gave a different picture'); byPose.set(key, e.sha256);
      fs.writeFileSync(path.join(pictures, name), png, { flag: 'wx' }); totalBytes += e.bytes;
      frames.push(entry(done, fps, f, e.bytes, e.sha256, frames[f - 1]));
    }
    ledger.seal(); const distinct = new Set(frames.map(x => x.sha256)).size;
    need(distinct > 1, 'Every picture came out the same');
    need(JSON.stringify(fs.readdirSync(pictures).sort()) === JSON.stringify(frames.map(x => x.name)), 'The picture folder holds unexpected files');
    for (const x of frames) need(sha(fs.readFileSync(path.join(pictures, x.name))) === x.sha256, 'A written picture changed: ' + x.name);
    need(!errors.length && !l.blocked.length, 'The page reported an error or tried to go online: ' + errors[0]);
    need(check(at.src.path).receipt === input.receipt && JSON.stringify(code()) === JSON.stringify(used), 'The prepared folder or the code changed meanwhile');
    for (const s of seen.seams) if (s.worstUncovered.count) warnings.push(s.joint + ': up to ' + s.worstUncovered.count + ' uncovered joint samples (worst at frame ' + s.worstUncovered.frame + '), in ' + s.framesWithUncovered + ' of ' + count + ' frames. Look for a gap.');
    const manifest = json({ schemaVersion: 1, kind: 'moon-still-choreography-picture-sequence-test', approved: false, requiresReview: true, complete: true, movie: false,
      recipeSHA256: input.report.recipeSHA256, planSHA256: input.report.planSHA256, preparedReceiptSHA256: input.receipt, codeSHA256: used, directions: input.report.directions,
      width: S.W, height: S.H, clock: { fps, frames: count, seconds: count / fps, rule: 'picture i is shown from i / fps to (i + 1) / fps' },
      distinctPictures: distinct, totalBytes, segments: done.segments, transitions: done.transitions, seams: { radius: RADIUS, note: 'Approximate counts, not proof of a visible gap', joints: seen.seams }, warnings, frames });
    // Written aside first, then the mark goes, then the manifest appears in one step. If any of that fails, the mark is there and the manifest is not.
    await stageVideo(path.join(dest, DONE), part => { fs.writeFileSync(part, manifest, { flag: 'wx' }); fs.unlinkSync(mark); });
    return { dest, count, fps, distinct, warnings };
  } catch (e) {
    try { fs.writeFileSync(mark, json({ complete: false, approved: false, planned: count, written: frames.length, error: e.message })); } catch {}
    throw e;
  } finally { if (browser) await browser.close().catch(() => {}); } // too late to change the result
}

if (require.main === module) {
  const a = process.argv.slice(2);
  Promise.resolve().then(() => { need(a.length === 2, 'Usage: node render-choreo.js PREPARED-FOLDER NEW-FOLDER'); return render(...a.map(x => path.resolve(x))); })
    .then(r => console.log(r.count + ' pictures at ' + r.fps + ' fps, ' + r.distinct + ' different, in ' + r.dest + '\nUnapproved TEST. No movie was made.\n' + r.warnings.map(w => 'WARNING: ' + w).join('\n')))
    .catch(e => { console.error('NOT COMPLETE: ' + e.message); process.exitCode = 1; });
}
module.exports = { render, check, entry, DONE, MAX_BYTES };
