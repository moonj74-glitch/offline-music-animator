'use strict';
// Written graphics directions for any selected Music Motif Extension motion recipe:
//   camera-direction  motion JSON + written camera directions (.txt) -> the Parallax Studio's canonical camera plan, every frame checked
//   focus-direction   motion JSON + that camera plan + written focus directions (.txt) -> the Depth Focus Studio's canonical focus plan
// Uses the unchanged, pure TEST modules in ../vendor/graphics (parse + compile only). No rendering, browser, GPU or movie here:
// frame rendering of these plans stays in the TEST studios (not integrated; see the registry).
const path = require('node:path');
const G = require('./guard'), integrity = require('./integrity');
const need = (v, m) => { if (!v) throw Error(m); }, json = o => Buffer.from(JSON.stringify(o, null, 2) + '\n');
const GV = path.join(__dirname, '..', 'vendor', 'graphics');
let D = null;
function deps() {
  if (D) return D; integrity.check();
  D = { S: require(path.join(GV, 'Moon Graphic Parallax Studio - TEST', 'parallax-core')), WC: require(path.join(GV, 'Moon Graphic Camera Direction - TEST', 'direction-core')),
    WF: require(path.join(GV, 'Moon Graphic Focus Direction - TEST', 'focus-direction-core')), Q: require(path.join(__dirname, '..', 'vendor', 'lipsync', 'bound-cue-patch')) };
  return D;
}
const utf8 = b => new TextDecoder('utf-8', { fatal: true }).decode(b);
const F = (p, role, ext, limit) => ({ path: p, role, kind: 'file', ext, limit });
function open(o, spec) { const c = G.resolveAll({ ...spec, out: { path: o.out, role: 'Output folder', kind: 'dir' } }); return { c, r: Object.fromEntries(Object.keys(spec).map(k => [k, G.readStable(c[k])])) }; }
async function source(d, x) { d.Q.parseJSON(utf8(x.bytes)); return d.S.verifySource(new Uint8Array(x.bytes)); } // duplicate keys refused before the studio's own parse

async function cameraDirection(o) {
  const d = deps(), { c, r } = open(o, { source: F(o.source, 'Motion recipe', ['.json'], 1000000), directions: F(o.directions, 'Camera directions', ['.txt'], 16384) });
  const v = await source(d, r.source), text = utf8(r.directions.bytes), x = d.WC.compile(v, text), plan = Buffer.from(d.S.bytes(x.plan));
  need(JSON.stringify(d.WC.toPlan(v, d.WC.format(x.plan))) === JSON.stringify(x.plan), 'Plan cannot be restated as written directions without changing it');
  G.unchanged([r.source, r.directions]); const dir = G.freshFolder(c.out, 'Studio Camera Direction');
  const receipt = { kind: 'moon-studio-camera-direction', approved: false, renderReady: false, requiresReview: true, rendered: false, sourceSha256: r.source.sha256, revisionSha256: v.revisionSha256,
    directionsSha256: r.directions.sha256, canonicalPlanSha256: G.sha(plan), canonicalDirections: d.WC.format(x.plan), report: x.report, codeIntegrity: integrity.summary(),
    note: 'Every frame validated by the unchanged Parallax Studio compile (its own margin rule). No frames were drawn; preview and render with the Parallax / Depth Focus TEST studios.' };
  G.writeNew(dir, 'Canonical Camera Plan.json', plan); G.writeNew(dir, 'Exact Camera Directions.txt', r.directions.bytes); G.writeNew(dir, 'Camera Direction Receipt.json', json(receipt));
  return { directory: dir, plan: path.join(dir, 'Canonical Camera Plan.json'), canonicalPlanSha256: receipt.canonicalPlanSha256, framesValidated: x.report.framesValidated, changedFrames: x.report.changedFrames, minimumConservativeMarginPx: x.report.minimumConservativeMarginPx };
}
async function focusDirection(o) {
  const d = deps(), { c, r } = open(o, { source: F(o.source, 'Motion recipe', ['.json'], 1000000), camera: F(o.camera, 'Camera plan', ['.json'], 1000000), directions: F(o.directions, 'Focus directions', ['.txt'], 16384) });
  const v = await source(d, r.source), cam = d.S.compile(v, d.Q.parseJSON(utf8(r.camera.bytes)));
  need(Buffer.from(d.S.bytes(cam.plan)).equals(r.camera.bytes), 'Camera plan must be the exact canonical plan (as written by studio camera-direction)');
  const text = utf8(r.directions.bytes), x = d.WF.compile(v, cam, r.camera.sha256, text), plan = Buffer.from(d.S.bytes(x.plan));
  need(JSON.stringify(d.WF.toPlan(v, r.camera.sha256, d.WF.format(x.plan))) === JSON.stringify(x.plan), 'Focus plan cannot be restated as written directions without changing it');
  G.unchanged([r.source, r.camera, r.directions]); const dir = G.freshFolder(c.out, 'Studio Focus Direction');
  const receipt = { kind: 'moon-studio-focus-direction', approved: false, renderReady: false, requiresReview: true, rendered: false, sourceSha256: r.source.sha256, revisionSha256: v.revisionSha256,
    cameraPlanSha256: r.camera.sha256, directionsSha256: r.directions.sha256, canonicalFocusPlanSha256: G.sha(plan), canonicalDirections: d.WF.format(x.plan), report: x.report, codeIntegrity: integrity.summary(),
    note: 'Compiled by the unchanged Depth Focus Studio core against the exact camera plan. No frames were drawn.' };
  G.writeNew(dir, 'Canonical Focus Plan.json', plan); G.writeNew(dir, 'Exact Focus Directions.txt', r.directions.bytes); G.writeNew(dir, 'Focus Direction Receipt.json', json(receipt));
  return { directory: dir, plan: path.join(dir, 'Canonical Focus Plan.json'), canonicalFocusPlanSha256: receipt.canonicalFocusPlanSha256 };
}
// gpt-camera: a short mood brief + motion recipe -> GPT writes camera directions in the grammar above -> compiled by cameraDirection.
// The paid call goes through ../../direction.js (same key, $2/month local reservation ledger, 3000-byte prompt cap). One retry with the compile error.
function gptPrompt(ctx, brief, error, layers = []) {
  const props = layers.filter(l => ctx.visibleIds.includes(l.id) && l.motif).map(l => `${l.id}=${l.motif.type} at ${l.motif.x},${l.motif.y} size ${l.motif.size}`).join('; ');
  const lines = ['Write camera directions for a parallax music-video shot. Reply with ONLY the directions, no prose, no code fences.',
    `Stage ${ctx.width}x${ctx.height} px, ${ctx.fps} fps, frames 0..${ctx.frames - 1}. Layer IDs (case-sensitive): ${ctx.visibleIds.join(' ')}.`,
    ...(props ? ['Layers (centre x,y and size in px): ' + props + '.', 'Every prop must stay fully on stage on every frame. If props are near the edges, zoom below 1 (pull back) and pan toward the subject instead of zooming in.'] : []),
    'Exact grammar, one clause per line, in this order:',
    'pivot x N y N px; before neutral|hold; after neutral|hold',
    'layer ID depth D   (D 0..1, 1 = nearest, moves most)',
    'at frame I pan x N y N px zoom Z roll R deg ease linear|smoothstep|hold',
    `Rules: frames strictly ascending, last key ease hold, zoom 0.75..1.5, roll -30..30, plain decimals (max 3 decimals). Keep pans under ${Math.round(ctx.width / 20)} px and zoom near 1 so props stay on stage.`,
    'Example:', 'pivot x 320 y 180 px; before neutral; after hold', 'layer prop-0 depth 1', 'layer prop-1 depth 0.5',
    'at frame 0 pan x 0 y 0 px zoom 1 roll 0 deg ease smoothstep', 'at frame 23 pan x -8 y 4 px zoom 1.05 roll 2 deg ease hold',
    '', 'Mood brief from the director:', brief.trim()];
  if (error) lines.push('', 'Your previous attempt was rejected: ' + error.slice(0, 300) + '. Fix it and keep motion gentler.');
  return lines.join('\n') + '\n';
}
const cleanReply = t => t.split('\n').map(l => l.trim()).filter(l => /^(pivot|layer|at) /i.test(l)).join('\n') + '\n';

async function gptCamera(o, x = {}) {
  const d = deps(), { c, r } = open(o, { source: F(o.source, 'Motion recipe', ['.json'], 1000000), brief: F(o.brief, 'Mood brief', ['.txt'], 1000) });
  const v = await source(d, r.source), ctx = d.WC.context(v), brief = utf8(r.brief.bytes);
  const ask = x.direction || require(path.join(__dirname, '..', '..', 'direction.js')).execute;
  const dir = G.freshFolder(c.out, 'Studio GPT Camera');
  let error = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const name = `Camera Directions - try ${attempt}.txt`, replyFile = path.join(dir, `GPT Reply - try ${attempt}.txt`);
    G.writeNew(dir, `GPT Prompt - try ${attempt}.txt`, gptPrompt(ctx, brief, error, v.project.scene.layers));
    await ask({ run: true, brief: path.join(dir, `GPT Prompt - try ${attempt}.txt`), output: replyFile });
    const text = cleanReply(require('node:fs').readFileSync(replyFile, 'utf8'));
    G.writeNew(dir, name, text);
    try { d.WC.compile(v, text); } catch (e) { error = e.message; continue; }
    return { ...(await cameraDirection({ source: o.source, directions: path.join(dir, name), out: dir })), gptFolder: dir, attempts: attempt };
  }
  throw Error('GPT camera directions were rejected twice; see ' + dir + ' (last error: ' + error + ')');
}
module.exports = { cameraDirection, focusDirection, gptCamera, gptPrompt, cleanReply };
