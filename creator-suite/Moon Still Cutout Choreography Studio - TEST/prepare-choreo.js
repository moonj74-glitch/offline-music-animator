#!/usr/bin/env node
'use strict';
// Stages a choreographed cutout: the recipe's ten registered pieces, its plate and one compiled pose per frame. Makes no movie.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const C = require('./choreo-core'), S = require('../Moon Still Character Workshop v2 - TEST/still-core');
const G = require('../../studio/lib/guard'), PNG = require('../../studio/lib/png');
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), need = (q, m) => { if (!q) throw Error(m); };
const json = o => Buffer.from(JSON.stringify(o, null, 2) + '\n');

function picture(assets, name, rgba) {
  const text = assets[name], b = Buffer.from(typeof text === 'string' ? text : '', 'base64');
  need(b.length && b.toString('base64') === text, name + ': not a plain base64 PNG');
  let p; try { p = PNG.decode(b, { rgba }); } catch (e) { throw Error(name + ': ' + e.message); }
  need(p.width === S.W && p.height === S.H, name + ': picture must be ' + S.W + ' x ' + S.H);
  return { bytes: b, rgba: p.rgba };
}

// Everything that will be written, as { file name: bytes }. Throws before anything exists if the motion cannot be real.
function prepare(recipeBytes, planBytes) {
  const text = b => new TextDecoder('utf-8', { fatal: true }).decode(b), recipe = JSON.parse(text(recipeBytes)), plan = JSON.parse(text(planBytes));
  const recipeSHA256 = sha(recipeBytes), done = C.compile(recipe, recipeSHA256, plan);
  const distinct = new Set(done.poses.map(p => S.ids.map(n => p[n]).join())).size;
  need(distinct > 1, 'No joint moves in this plan, so there is no choreography to prepare. Raise the energy or choose another action.');
  const files = { 'recipe.json': recipeBytes, 'plan.json': planBytes, 'plate.png': picture(recipe.assets, 'plate').bytes, 'still.png': picture(recipe.assets, 'still').bytes };
  const layers = S.order.map((name, i) => {
    const { bytes, rgba } = picture(recipe.assets, name, true), want = recipe.report.primaryByRole[name] + recipe.report.padByRole[name] + (recipe.partition.underlap ? recipe.report.underByRole[name] : 0);
    let pixels = 0; for (let a = 3; a < rgba.length; a += 4) if (rgba[a]) pixels++;
    need(pixels > 0 && pixels === want, name + ': the piece has ' + pixels + ' visible pixels, but the recipe reports ' + want);
    const file = 'layer-' + String(i + 1).padStart(2, '0') + '-' + name + '.png'; files[file] = bytes;
    return { name, parent: S.nodes[name].parent || null, image: file };
  });
  // No "image" or "video" on the scene: the scene renderer refuses it instead of making a movie of a still.
  files['scene-project.json'] = json(C.sceneProject({ kind: 'moon-still-choreography-scene-test', approved: false, width: S.W, height: S.H, fps: 0, frames: 0,
    boundaries: [], scenes: [{ id: 'still-workshop', plate: 'plate.png', layers, rig: null }] }, done));
  const report = { schemaVersion: 1, kind: 'moon-still-choreography-prepared-test', approved: false, requiresReview: true, movie: false,
    recipeSHA256, planSHA256: sha(planBytes), sourceStillSHA256: recipe.sourceSHA256, directions: plan.directions,
    clock: { fps: done.fps, frames: done.frames, seconds: done.frames / done.fps, key: 'frame i is at (i + 0.5) / frames of the scene' },
    distinctPoses: distinct, segments: done.segments, transitions: done.transitions, jointLimitClamps: done.clamps.length,
    worstStageMarginPx: done.bounds.worstMargin, framesOutsideStage: done.bounds.framesOutside,
    warnings: [...done.warnings, 'Only render-choreo.js reads this scene. It makes numbered pictures, not a movie.',
      'The recipe names its source picture only by SHA-256; that picture was not opened or compared.'],
    files: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, sha(b)])) };
  files['Receipt.json'] = json(report);
  return { files, report };
}

function main(args) {
  need(args.length === 3, 'Usage: node prepare-choreo.js RECIPE.json PLAN.json NEW-FOLDER');
  const [r, p, out] = args.map(a => path.resolve(a)), dest = G.lexical(out, 'Output folder');
  const at = G.resolveAll({ recipe: { path: r, role: 'Recipe', kind: 'file', ext: ['.json'], limit: 12000000 }, plan: { path: p, role: 'Plan', kind: 'file', ext: ['.json'], limit: 64000 },
    parent: { path: path.dirname(dest), role: 'Output parent', kind: 'dir' } });
  need(!fs.existsSync(dest), 'The output folder already exists. Choose a new name; nothing is replaced.');
  const recipe = G.readStable(at.recipe), plan = G.readStable(at.plan), { files, report } = prepare(recipe.bytes, plan.bytes);
  const part = fs.mkdtempSync(path.join(at.parent.path, '.prepare-TEST-'));
  try {
    for (const [n, b] of Object.entries(files)) fs.writeFileSync(path.join(part, n), b, { flag: 'wx' });
    G.unchanged([recipe, plan]);
    fs.renameSync(part, dest); // the finished folder appears in one step, and Windows refuses if the name was taken meanwhile
  } catch (e) { fs.rmSync(part, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); throw e; }
  console.log('Prepared ' + report.clock.frames + ' frames at ' + report.clock.fps + ' fps, ' + report.distinctPoses + ' different poses, in ' + dest + '\nUnapproved TEST. No movie was made.\n' + report.warnings.map(w => 'WARNING: ' + w).join('\n'));
}
if (require.main === module) try { main(process.argv.slice(2)); } catch (e) { console.error('NOT PREPARED: ' + e.message); process.exitCode = 1; }
module.exports = { prepare };
