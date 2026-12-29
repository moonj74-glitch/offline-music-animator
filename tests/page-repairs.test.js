'use strict';
// Page faults found on December 26, 2026. The page checks need Playwright with a Chromium (CHROMIUM_EXECUTABLE or its own) and are skipped without one.
const { test, before, after } = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm'), { pathToFileURL } = require('node:url'), { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..'), SUITE = path.join(ROOT, 'creator-suite'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'animator-pages-'));
let pw = null; try { pw = require('playwright'); } catch { }
const skip = pw ? false : 'Playwright is not installed';
let browser;
before(async () => { if (pw) browser = await pw.chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined }); });
after(async () => { await browser?.close(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); });
const file = (name, text) => { const p = path.join(tmp, name); fs.writeFileSync(p, text); return p; };
async function open(t, rel, early) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }), errors = []; page.on('pageerror', e => errors.push(e.message));
  if (early) await page.addInitScript(early);
  await page.goto(pathToFileURL(path.join(ROOT, rel)).href);
  t.after(async () => { await page.close(); assert.deepEqual(errors, [], rel); });
  return page;
}
// Replaces some functions of a page's shared module as the page loads it (the modules are frozen).
const swap = (name, over) => '(()=>{let m;Object.defineProperty(window,' + JSON.stringify(name) + ',{get:()=>m,set(v){m={...v,...(' + over + ')(v)}}})})();';
// A motion recipe made by the Foundry page itself, the way a person would make one.
const motion = async t => { const p = await open(t, suite('Moon Graphic Foundry v2')), [d] = await Promise.all([p.waitForEvent('download'), p.locator('#motionJson').click()]), to = path.join(tmp, 'motion-' + Date.now() + '.json'); await d.saveAs(to); return to; };
const suite = n => 'creator-suite/' + n + ' - TEST/index.html';
// The first animation frame carries a time from before the click, as a real browser's can.
const lateClick = () => { const real = window.requestAnimationFrame.bind(window); let first = true; window.requestAnimationFrame = cb => real(t => { const old = first; first = false; cb(old ? t - 500 : t); }); };

for (const name of ['Moon Graphic Foundry v2', 'Moon Foundry Music Motif Extension']) test(name + ': dragging, importing and Generate', { skip }, async t => {
  const page = await open(t, suite(name)), id = s => page.locator('#' + s);
  await id('dimensions').selectOption('720x1280'); await id('generate').click();
  await id('layers').locator('button').first().click();
  await id('x').fill('360'); await id('y').fill('640'); await id('apply').click();
  const at = await id('canvas').evaluate(c => { const b = c.getBoundingClientRect(), s = Math.min(b.width / c.width, b.height / c.height); return { x: b.left + b.width / 2, y: b.top + b.height / 2, s, bars: b.width - c.width * s }; });
  assert.ok(at.bars > 50, 'the portrait picture has empty bars beside it');
  const send = (type, dx, pointerId) => id('canvas').evaluate((c, [type, x, y, pointerId]) => { c.setPointerCapture = () => { }; c.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId, button: 0, bubbles: true })); }, [type, at.x + dx, at.y, pointerId]);
  await send('pointerdown', 0, 1); await send('pointermove', 20, 1);
  await send('pointerdown', 0, 2); await send('pointermove', 90, 2); await send('pointerup', 90, 2); // a second finger
  await send('pointerup', 20, 1);
  assert.ok(Math.abs(Number(await id('x').inputValue()) - (360 + 20 / at.s)) <= 1.5, 'the layer follows the first pointer: ' + await id('x').inputValue());
  const picked = await id('layers').locator('button.on').textContent();
  await id('count').evaluate(e => { e.value = ''; }); await id('generate').click();
  assert.match(await id('editorStatus').textContent(), /Blocked/); await id('hide').click();
  assert.match(await id('editorStatus').textContent(), /updated/, 'the picked layer is still picked after a refused Generate'); assert.ok(picked);
  await id('seed').evaluate(e => { e.value = ''; }); await id('add').click(); assert.match(await id('editorStatus').textContent(), /Blocked/);
  await id('hide').click(); assert.match(await id('editorStatus').textContent(), /updated/, 'and after a refused Add');
  await id('import').setInputFiles(file('bad.json', '{')); await page.waitForFunction(() => /rejected/.test(document.getElementById('exportStatus').textContent));
  assert.equal(await id('import').inputValue(), '', 'the same file can be chosen again');
});
test('Look pages let the same template be chosen again', { skip }, async t => {
  const MOTION = await motion(t), a = await open(t, suite('Moon Graphic Look Templates')); await a.locator('#source').setInputFiles(MOTION); await a.waitForFunction(() => !document.getElementById('importTemplate').disabled);
  await a.locator('#importTemplate').setInputFiles(file('t.json', '{}')); await a.waitForFunction(() => /rejected/.test(document.getElementById('templateStatus').textContent)); assert.equal(await a.locator('#importTemplate').inputValue(), '');
  const b = await open(t, suite('Moon Graphic Look Continuity')); await b.locator('#source').setInputFiles(MOTION); await b.waitForFunction(() => !document.getElementById('template').disabled);
  await b.locator('#template').setInputFiles(file('t2.json', '{}')); await b.waitForFunction(() => /rejected/.test(document.getElementById('templateInfo').textContent)); assert.equal(await b.locator('#template').inputValue(), '');
  await b.locator('#source').setInputFiles(file('copy.json', fs.readFileSync(MOTION, 'utf8'))); await b.waitForFunction(() => !document.getElementById('template').disabled); assert.equal(await b.locator('#template').inputValue(), '');
});
test('Written Rhythm keeps the written directions when a source is chosen', { skip }, async t => {
  const MOTION = await motion(t), page = await open(t, suite('Moon Written Rhythm Director')); await page.locator('#direction').fill('my own words'); await page.locator('#source').setInputFiles(MOTION);
  await page.waitForFunction(() => /SHA256/.test(document.getElementById('sourceInfo').textContent)); assert.equal(await page.locator('#direction').inputValue(), 'my own words');
});
test('Group Direction keeps written directions when the placement is verified again', { skip }, async t => {
  const page = await open(t, suite('Moon Graphic Group Direction Studio'), swap('GroupMotionStudio', '()=>({verifyBundle:async()=>({memberIds:["a"],hashes:{},sourceMembers:[],motion:{totalFrames:window.shots=(window.shots||40)+20,fps:30}})})'));
  for (const id of await page.evaluate(() => window.GroupMotionStudio.FILES)) await page.locator('#' + id).setInputFiles(file(id + '.json', '{}'));
  const verify = async () => { await page.locator('#verify').click(); await page.waitForFunction(() => /Verified/.test(document.getElementById('verifyStatus').textContent)); return page.locator('#direction').inputValue(); };
  assert.match(await verify(), /at frame 59 /); assert.match(await verify(), /at frame 79 /, 'an untouched example follows the new length');
  await page.locator('#direction').fill('my own words'); assert.equal(await verify(), 'my own words');
  await page.locator('#example').click(); assert.match(await verify(), /at frame 119 /, 'so does an example put in with the button');
});
test('Cutout Choreography refuses to build over directions that were not read, and plays at the set speed', { skip }, async t => {
  const page = await open(t, suite('Moon Still Cutout Choreography Studio'), swap('StillRig', '()=>({validateRecipe(){},order:[],world:()=>({})})') + // a stand-in recipe and plan: 480 frames at 24 a second
    swap('Choreo', 'C=>({makePlan:()=>({directions:""}),validatePlan(){},compile:()=>({frames:480,fps:24,poses:Array(480).fill({}),segments:[{action:"walk",start:0,end:480}],transitions:[],clamps:[],warnings:[],bounds:{worstMargin:1,worstFrame:0,framesOutside:[]}})})') +
    'window.Image=function(){return Object.defineProperties(document.createElement("canvas"),{decode:{value:async()=>{}},naturalWidth:{get:()=>StillRig.W},naturalHeight:{get:()=>StillRig.H}})};');
  await page.locator('#recipe').setInputFiles(file('recipe.json', JSON.stringify({ schemaVersion: 2, sourceSHA256: '', assets: {}, partition: {}, report: {} }))); await page.waitForFunction(() => !document.getElementById('build').disabled);
  const say = () => page.locator('#planStatus').textContent(); await page.locator('#add').click(); await page.locator('#fps').selectOption('24');
  await page.locator('#directions').fill('something new'); await page.locator('#build').click(); assert.match(await say(), /written directions were changed/);
  await page.locator('#directions').fill(''); await page.locator('#build').click(); assert.match(await say(), /Built 480 frames/);
  await page.locator('#directions').fill('walk for 2 seconds'); await page.locator('#parse').click(); assert.match(await page.locator('#parseStatus').textContent(), /Read 1 clip/);
  await page.locator('#recipe').setInputFiles(file('recipe2.json', JSON.stringify({ schemaVersion: 2, sourceSHA256: 'b', assets: {}, partition: {}, report: {} }))); await page.waitForFunction(() => !document.getElementById('build').disabled);
  await page.locator('#add').click(); await page.locator('#build').click(); assert.match(await say(), /written directions were changed/, 'another recipe has not read them');
  await page.locator('#directions').fill(''); await page.locator('#build').click(); assert.match(await say(), /Built 480 frames/);
  const f = await page.evaluate(async () => { document.getElementById('play').click(); const a = performance.now(); await new Promise(r => setTimeout(r, 2000)); return [Number(document.getElementById('scrub').value), (performance.now() - a) * 24 / 1000]; });
  assert.ok(Math.abs(f[0] - f[1]) <= 3, 'frame ' + f[0] + ', expected about ' + f[1]);
});
test('Scene Forge 3D: the file button can be reached with the keyboard', { skip }, async t => {
  const page = await open(t, 'creator-suite/Moon Scene Forge - 3D TEST/index.html'); let reached = false;
  for (let i = 0; i < 80 && !reached; i++) { await page.keyboard.press('Tab'); reached = await page.evaluate(() => document.activeElement.id === 'import'); }
  assert.ok(reached); assert.notEqual(await page.locator('label.file').evaluate(e => getComputedStyle(e).outlineStyle), 'none');
});
test('Motion Studio starts playing even when the first frame is older than the click', { skip }, async t => {
  const page = await open(t, suite('Motion Studio'), lateClick); await page.locator('#play').click(); await page.waitForTimeout(400);
  assert.ok(Number(await page.locator('#scrub').inputValue()) > 0);
});
test('Pair player: a frame older than the click does not stop playback, and the picture keeps up', { skip }, async t => {
  // a stand-in folder whose pictures take longer to load than one frame lasts
  const page = await open(t, 'animation-pair-player/index.html', '(' + lateClick + ')();' + swap('PairReviewSource', `()=>({
    verifyFileSet: async () => ({ frames: { width: 8, height: 8, first: 0, last: 90, fps: 30, count: 91, changedFrames: [], unchangedFrames: [], totalBytes: 1 }, checkedPairs: 91, checkedPngFiles: 182, manifestSHA256: 'x' }),
    loadPair: async () => { await new Promise(r => setTimeout(r, 60)); const c = document.createElement('canvas'); c.width = c.height = 8; return { a: c, b: c, row: { changedPixels: 0, maxAbsDiff: 0 }, close() { } }; } })`));
  await page.locator('#verify').click(); await page.waitForFunction(() => !document.getElementById('play').disabled); await page.locator('#play').click(); await page.waitForTimeout(900);
  assert.doesNotMatch(await page.locator('#status').textContent(), /rejected/); assert.match(await page.locator('#clockStatus').textContent(), /Playing/);
  assert.ok(Number(/frame (\d+)/.exec(await page.locator('#display').textContent())?.[1]) > 3, await page.locator('#display').textContent());
});
test('Studio player: the picture keeps up when a pair loads slower than one frame lasts', { skip }, async t => {
  const page = await open(t, 'studio/player/index.html', swap('StudioPairSource', `()=>({
    verifyFolder: async () => ({ width: 8, height: 8, totalFrames: 90, fps: 30, changedFrames: [], checkedPairs: 90, checkedPngFiles: 180, manifestSHA256: 'x', audioBinding: { sha256: 'x' }, sources: { wav: { name: 'a.wav' } } }),
    verifyWav: async f => ({ blob: f, sha256: 'x', info: {} }),
    loadPair: async () => { await new Promise(r => setTimeout(r, 60)); const c = document.createElement('canvas'); c.width = c.height = 8; return { a: c, b: c, row: { diffPixels: 0, maxAbsDiff: 0, baselineControls: [], candidateControls: [] }, close() { } }; } })`) +
    swap('CuePlayback', `()=>({ createCuePlayback: o => { let f = 0, timer; return { loadLocal: async () => true, seekFrame(n) { o.onFrame(f = n); }, async play() { Object.defineProperty(o.audio, 'paused', { value: false }); timer = setInterval(() => o.onFrame(++f), 33); }, pause() { clearInterval(timer); }, dispose() { clearInterval(timer); } }; } })`));
  await page.locator('#wav').setInputFiles(file('a.wav', 'x')); await page.locator('#folder').dispatchEvent('input'); await page.waitForFunction(() => !document.getElementById('play').disabled);
  await page.locator('#play').click(); await page.waitForTimeout(900);
  assert.ok(Number(/frame (\d+)/.exec(await page.locator('#display').textContent())?.[1]) > 3, await page.locator('#display').textContent());
});
test('Pair player: going back while a frame loads does not show the frame that was left', { skip }, async t => {
  const page = await open(t, 'animation-pair-player/index.html', swap('PairReviewSource', `()=>({
    verifyFileSet: async () => ({ frames: { width: 8, height: 8, first: 0, last: 90, fps: 30, count: 91, changedFrames: [], unchangedFrames: [], totalBytes: 1 }, checkedPairs: 91, checkedPngFiles: 182, manifestSHA256: 'x' }),
    loadPair: async (_, f) => { (window.asked ||= []).push(f); if (f === 20) await new Promise(r => { window.finish = r; }); const c = document.createElement('canvas'); c.width = c.height = 8; return { a: c, b: c, row: { changedPixels: 0, maxAbsDiff: 0 }, close() { } }; } })`));
  await page.locator('#verify').click(); await page.waitForFunction(() => /frame 0/.test(document.getElementById('display').textContent));
  const shown = await page.evaluate(async () => { const seen = [], d = document.getElementById('display'); new MutationObserver(() => seen.push(d.textContent)).observe(d, { childList: true, characterData: true, subtree: true });
    const s = document.getElementById('scrub'); for (const v of [20, 0]) { s.value = v; s.dispatchEvent(new Event('input')); await new Promise(r => setTimeout(r, 50)); } window.finish(); await new Promise(r => setTimeout(r, 100)); return seen; });
  assert.deepEqual(shown.filter(x => /frame 20/.test(x)), []); assert.match(await page.locator('#display').textContent(), /frame 0/);
});
test('Cutout Choreography: a plan still being read is not put into a recipe chosen meanwhile', { skip }, async t => {
  const page = await open(t, suite('Moon Still Cutout Choreography Studio'), swap('StillRig', '()=>({validateRecipe(){},order:[],world:()=>({})})') + swap('Choreo', 'C=>({validatePlan(){}})') +
    'window.Image=function(){return Object.defineProperties(document.createElement("canvas"),{decode:{value:async()=>{}},naturalWidth:{get:()=>StillRig.W},naturalHeight:{get:()=>StillRig.H}})};');
  const recipe = JSON.stringify({ schemaVersion: 2, sourceSHA256: '', assets: {}, partition: {}, report: {} }), ready = () => page.waitForFunction(() => !document.getElementById('build').disabled);
  await page.locator('#recipe').setInputFiles(file('a.json', recipe)); await ready(); const sha = /[0-9a-f]{64}/.exec(await page.locator('#recipeStatus').textContent())[0];
  await page.evaluate(() => { const real = File.prototype.text; File.prototype.text = async function () { if (this.name === 'plan.json') await new Promise(r => { window.finish = r; }); return real.call(this); }; });
  await page.locator('#importPlan').setInputFiles(file('plan.json', JSON.stringify({ source: { recipeSHA256: sha }, fps: 24, blend: 0, directions: 'old words', clips: [] }))); await page.waitForFunction(() => window.finish);
  await page.evaluate(() => { const i = document.getElementById('recipe'), d = new DataTransfer(); d.items.add(new File(['{'], 'b.json')); i.files = d.files; i.dispatchEvent(new Event('change')); window.finish(); });
  await page.waitForFunction(() => document.getElementById('parseStatus').textContent !== 'Load a recipe first.'); assert.match(await page.locator('#parseStatus').textContent(), /Another recipe was chosen/); assert.notEqual(await page.locator('#directions').inputValue(), 'old words');
});
test('Studio player: the same folder can be chosen again', { skip }, async t => {
  const page = await open(t, 'studio/player/index.html'); await page.locator('#folder').evaluate(e => { window.cleared = 0; const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); Object.defineProperty(e, 'value', { get: d.get, set(v) { if (v === '') window.cleared++; d.set.call(this, v); } }); e.addEventListener('click', x => x.preventDefault()); e.click(); });
  assert.equal(await page.evaluate(() => window.cleared), 1);
});
test('a full-length picture layer can be added to a long base', () => {
  const P = require(path.join(SUITE, 'Moon Graphic Overlay Timeline - TEST', 'overlay-plan.js')), H = c => c.repeat(64);
  const base = { sha256: H('a'), bytes: 9, width: 1920, height: 1080, frames: 3000 }, png = { kind: 'png', sha256: H('b'), bytes: 9, width: 1920, height: 1080, frames: 1 };
  const one = P.makeLayer(base, png), plan = layers => ({ schemaVersion: 1, kind: 'moon-graphic-overlay-test', approved: false, fps: 30, base, layers });
  P.validate(plan([one])); assert.ok(one.end > 1400);
  const small = { ...one, end: 700 }; P.validate(plan([small, P.makeLayer(base, png, P.work([small]))]));
  assert.equal(P.makeLayer({ ...base, frames: 100 }, png).end, 100);
});
test('Transition Window reports frames the original already had outside the stage', () => {
  const ids = ['j'], poses = [0, 1, 2, 3].map(i => ({ x: 0, y: 0, j: i === 3 ? 9 : 0 })), sha = 'a'.repeat(64);
  const run = (changedFrames, out) => { const to = poses.map((p, i) => changedFrames.includes(i) ? { ...p, j: out } : p), box = { self: {} };
    Object.assign(box.self, { TransitionWindow: { apply: () => ({ poses: to, windows: [{ a: 0, z: 2, channels: ['j'] }], changedFrames, method: {} }) }, MotionContinuity: { analyze: () => ({}) }, MotionCore: { limits: { j: [-99, 99] }, transform: (m, x, y) => [x + m, y] },
      Choreo: { compile: () => ({ poses, frames: 4, fps: 30, transitions: [], segments: [], warnings: [], bounds: { worstMargin: -1, worstFrame: 3, framesOutside: [3] } }) }, StillRig: { ids, W: 10, H: 10, world: p => ({ j: p.j }) } });
    vm.runInNewContext(fs.readFileSync(path.join(SUITE, 'Moon Still Transition Window Studio - TEST', 'window-studio.js'), 'utf8') + ';out=t=>{const W=self.WindowStudio,v=W.verify({sourceSHA256:t,partition:{padRadii:{}},regions:{j:{polygon:[[5,5]],pivot:[5,5]}}},t,{},t);return JSON.stringify(W.evaluate(v,W.candidateEnvelope(v,[])).report.candidateStageBounds)}', box);
    return JSON.parse(box.out(sha)); };
  assert.deepEqual(run([1], 1).framesOutside, [3]); assert.throws(() => run([1], 9), /outside stage at frame 1/);
});
test('no page prints a backslash and an n where a new line belongs', () => {
  const bad = []; for (const d of fs.readdirSync(SUITE, { withFileTypes: true })) if (d.isDirectory()) for (const f of fs.readdirSync(path.join(SUITE, d.name))) if (/ui\.js$/.test(f) && /\\\\n'/.test(fs.readFileSync(path.join(SUITE, d.name, f), 'utf8'))) bad.push(d.name);
  assert.deepEqual(bad, []);
});
test('every checksum list matches the files it names', () => {
  const sha = p => require('node:crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex');
  for (const d of ['creator-suite', 'animation-pair-player', 'depth-focus-export']) for (const i of JSON.parse(fs.readFileSync(path.join(ROOT, d, 'release-manifest.json'), 'utf8')).files) assert.equal(sha(path.join(ROOT, d, i.path)), i.sha256, d + '/' + i.path);
  for (const [p, h] of Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, 'studio', 'BUILD-MANIFEST.json'), 'utf8')).files)) assert.equal(sha(path.join(ROOT, 'studio', p)), h, p);
  assert.ok(fs.readFileSync(path.join(ROOT, 'depth-focus-export', 'focus-sequence.js'), 'utf8').includes(sha(path.join(SUITE, 'release-manifest.json'))));
});
test('protected areas on a video scene are refused before rendering', () => {
  const code = 'import sys;sys.path.insert(0,sys.argv[1]);import scene_stage as s;s.approved=lambda *a,**k:a[0];s.check_clip_lengths=lambda p:None\nb=dict(width=64,height=64,fps=12,frames=12,audio="a",boundaries=[],scenes=[dict(id="one",video="v")])\ns.validate(b);b["scenes"][0]["protect"]=[[0,0,.5,.5]]\ntry:\n s.validate(b);print("accepted")\nexcept ValueError as e:print(e)';
  const r = spawnSync('py', ['-B', '-c', code, ROOT], { encoding: 'utf8', windowsHide: true }); assert.match(r.stdout, /still images only/, r.stdout + r.stderr);
});
test('Still Character Workshop: the pink marks are the exact pixels an outline takes, never go stale and never reach the export', { skip }, async t => {
  const D = 'Moon Still Character Workshop v2', L = require(path.join(SUITE, D + ' - TEST', 'layer-partition')), tight = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'copper-finch-tight-outlines.json')));
  // Keep what the page hands to its own partition call, so the marks can be checked against taken().
  const page = await open(t, suite(D), swap('LayerPartition', 'v=>({partition:(s,w,h,r,...x)=>{const o=v.partition(s,w,h,r,...x);window.cut=[o,w,h,r];return o}})')), id = s => page.locator('#' + s), role = n => id('roles').locator('button', { hasText: new RegExp('^' + n) }).click();
  const pink = c => id(c).evaluate(e => { const d = e.getContext('2d').getImageData(0, 0, 640, 360).data, o = []; for (let i = 0; i < d.length; i += 4) if (d[i] === 255 && d[i + 1] === 47 && d[i + 2] === 208) o.push(i / 4); return o; });
  const save = async () => { await id('review').check(); const [d] = await Promise.all([page.waitForEvent('download'), id('export').click()]), to = path.join(tmp, 'still.json'); await d.saveAs(to); return fs.readFileSync(to, 'utf8'); };
  const at = async ([x, y]) => { const [a, b] = await id('editor').evaluate((e, [x, y]) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + e.clientLeft + x * e.clientWidth / 640, r.top + e.clientTop + y * e.clientHeight / 360]; }, [x, y]); await page.mouse.click(Math.round(a), Math.round(b)); };
  const ready = () => page.waitForFunction(() => !document.getElementById('build').disabled), said = () => id('takenStatus').textContent();
  await id('demo').click(); await ready(); await id('ownership').selectOption('frontmost'); await role('armR'); await id('build').click();
  assert.equal(await id('showTaken').isChecked(), false); assert.deepEqual([(await pink('editor')).length, (await pink('preview')).length, await said()], [0, 0, 'Off.']);
  const plain = await save(); await id('showTaken').check();
  const [marks, taken] = await page.evaluate(() => { const [o, w, h, r] = window.cut; return [Object.fromEntries(r.map(q => [q.name, LayerPartition.takenPixels(o, w, h, r, q.name).pixels])), LayerPartition.taken(o, w, h, r)]; });
  assert.deepEqual(Object.fromEntries(Object.entries(marks).map(([n, p]) => [n, p.length]).filter(([, c]) => c)), taken); assert.equal(taken.armR, 725);
  for (const n of ['head', 'body', 'foreL', 'armR']) { await role(n); assert.deepEqual(await pink('editor'), marks[n], n); }
  await id('scrub').fill('24'); assert.match(await said(), /^armR takes 725 pixels .*\nPose 25: carried up to 51\.0 px away\. Farthest in pose 31/); const moved = await pink('preview'); assert.ok(moved.length > 300); // turned edges blend
  const S = require(path.join(SUITE, D + ' - TEST', 'still-core')), m = S.world(S.build(S.demo(), JSON.parse(plain).settings).poses[24], S.demo()).armR, mean = a => a.reduce((s, q) => [s[0] + q[0] / a.length, s[1] + q[1] / a.length], [0, 0]);
  const want = mean(marks.armR.map(q => [q % 640, q / 640 | 0]).map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]])), got = mean(moved.map(q => [q % 640, q / 640 | 0])); assert.ok(Math.hypot(want[0] - got[0], want[1] - got[1]) < 2, 'the marks travel with the piece: ' + want + ' / ' + got);
  assert.equal(await save(), plain, 'the export is the same with the marks showing');
  const gone = async why => { assert.equal((await pink('editor')).length + (await pink('preview')).length, 0, why); assert.equal(await said(), 'Build to see the pixels.', why); };
  for (const [why, act] of [['outline point', () => id('undo').click()], ['ownership', () => id('ownership').selectOption('nearest')], ['padding', () => id('padRadius').fill('3')], ['invalid padding', () => id('padRadius').fill('99')], ['underlap', () => id('underlap').check()], ['pivot', async () => { await id('pivot').check(); await at([358, 134]); }], ['mask', () => id('mask').click()], ['threshold', () => id('threshold').fill('40')], ['cleared outline', () => id('empty').click()], ['new picture', () => id('demo').click()]]) {
    if (why !== 'outline point') { await id('demo').click(); await ready(); await id('ownership').selectOption('frontmost'); await role('armR'); await id('build').click(); assert.ok((await pink('editor')).length, 'marks before: ' + why); }
    await act(); if (why === 'new picture') await ready(); await gone(why);
    if (why === 'invalid padding' || why === 'cleared outline') { if (why === 'cleared outline') await id('build').click(); assert.match(await id(why === 'cleared outline' ? 'report' : 'editStatus').textContent(), /Blocked|must be an integer/); await gone(why + ', refused'); } }
  await id('ownership').selectOption('frontmost'); await role('armR'); await id('build').click(); assert.doesNotMatch(await said(), /Build before this/, 'a new picture has no build before it'); await id('scrub').fill('24');
  for (const [n, v] of Object.entries(tight)) { await role(n); await id('empty').click(); await id('contour').check(); for (const q of v.polygon) await at(q); if (v.pivot) { await id('pivot').check(); await at(v.pivot); } }
  await role('armR'); await id('build').click(); assert.match(await said(), /^armR takes 7 pixels .*Build before this: 725\.\nPose 25:/); assert.match(await id('frame').textContent(), /^25 /); assert.equal((await pink('editor')).length, 7); assert.match(await id('report').textContent(), /\n0 of 30452 source pixels unassigned/);
  const after = JSON.parse(await save()); for (const [n, v] of Object.entries(tight)) assert.deepEqual(after.regions[n].polygon, v.polygon, n);
  assert.equal(after.sourceSHA256, JSON.parse(plain).sourceSHA256); assert.deepEqual(after.assets.still, JSON.parse(plain).assets.still);
  assert.throws(() => L.takenPixels({ owner: [] }, 1, 1, [], 'armR'), /Unknown region/);
});
test('Still Character Workshop: one outline point moves by mouse, touch or number, and nothing else does', { skip }, async t => {
  const page = await open(t, suite('Moon Still Character Workshop v2')), id = s => page.locator('#' + s), role = n => id('roles').locator('button', { hasText: new RegExp('^' + n) }).click(), ready = () => page.waitForFunction(() => !document.getElementById('build').disabled);
  const S = require(path.join(SUITE, 'Moon Still Character Workshop v2 - TEST', 'still-core')), demo = S.demo();
  const css = ([x, y]) => id('editor').evaluate((e, [x, y]) => { const r = e.getBoundingClientRect(); return [r.left + e.clientLeft + x * e.clientWidth / 640, r.top + e.clientTop + y * e.clientHeight / 360].map(Math.round); }, [x, y]);
  const drag = async (a, b, end = () => page.mouse.up()) => { await id('editor').scrollIntoViewIfNeeded(); await page.mouse.move(...await css(a)); await page.mouse.down(); await page.mouse.move(...await css([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])); await page.mouse.move(...await css(b)); await end(); };
  const point = async () => [await id('pointNo').inputValue(), await id('pointX').inputValue(), await id('pointY').inputValue()].map(Number), says = () => id('editStatus').textContent();
  const save = async () => { await id('build').click(); await id('review').check(); const [d] = await Promise.all([page.waitForEvent('download'), id('export').click()]), to = path.join(tmp, 'edit.json'); await d.saveAs(to); return fs.readFileSync(to, 'utf8'); };
  const built = async why => assert.deepEqual([await id('scrub').isEnabled(), await id('review').isEnabled()], [true, true], why), stale = async why => assert.deepEqual([await id('scrub').isDisabled(), await id('review').isDisabled(), await id('export').isDisabled(), await id('takenStatus').textContent()], [true, true, true, 'Build to see the pixels.'], why);
  await id('editor').evaluate(e => { e.style.width = '642px'; e.style.height = '362px'; }); // one screen pixel a picture pixel
  await id('demo').click(); await ready(); await id('ownership').selectOption('frontmost'); await role('armR'); await id('showTaken').check(); const plain = await save(); await id('scrub').fill('24'); await id('move').check();
  assert.deepEqual(await point(), [0, 0, 0]); assert.equal(await id('undoMove').isDisabled(), true);
  // Picking a point, or missing every point, is not an edit.
  await drag([340, 120], [340, 120]); assert.deepEqual(await point(), [1, 340, 120]); await built('picked'); await drag([300, 300], [310, 310]); assert.deepEqual(await point(), [0, 0, 0]); await built('missed');
  await drag([410, 165], [420, 165]); assert.deepEqual(await point(), [0, 0, 0], 'a corner of another outline is out of reach'); await built('other outline');
  // Interrupted drags leave everything as it was.
  const letGo = async () => { await page.mouse.up(); };
  for (const [why, stop] of [['Escape', () => page.keyboard.press('Escape')], ['cancelled pointer', () => id('editor').evaluate(e => e.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 })))], ['window left', () => page.evaluate(() => window.dispatchEvent(new Event('blur')))], ['other tool', () => page.evaluate(() => { const p = document.getElementById('contour'); p.click(); document.getElementById('move').click(); })]]) {
    await drag([340, 120], [360, 150], async () => { assert.deepEqual(await point(), [1, 360, 150], 'live numbers'); await stop(); assert.deepEqual(await point(), [1, 340, 120], why); await letGo(); }); await built(why); assert.equal(await id('undoMove').isDisabled(), true, why); }
  await drag([340, 120], [360, 150], async () => { await page.evaluate(() => [...document.querySelectorAll('#roles button')].find(b => /^foreR/.test(b.textContent)).click()); await letGo(); }); await built('other piece'); await role('armR');
  await drag([340, 120], [360, 150], async () => { await page.evaluate(() => document.getElementById('demo').click()); await ready(); await letGo(); }); assert.equal(await id('undoMove').isDisabled(), true, 'new picture'); await role('armR'); await id('ownership').selectOption('frontmost'); assert.equal(await save(), plain, 'not one interrupted drag changed the export'); await id('scrub').fill('24');
  // Refused: flat, crossing itself, or not a place on the stage.
  await drag([405, 190], [330, 130]); assert.match(await says(), /cross itself.*stays at 405, 190/); await built('crossing'); await id('pointNo').fill('2'); await id('pointNo').blur(); assert.deepEqual(await point(), [2, 403, 120]);
  for (const v of ['640', '-1', '3.5', '']) { await id('pointX').fill(v); await id('pointX').blur(); assert.match(await says(), /whole number 0–639/, v); assert.deepEqual(await point(), [2, 403, 120]); await built('X ' + v); }
  // Past the edge the point stops at the edge. One undo puts exactly it back.
  await drag([403, 120], [700, -40]); assert.deepEqual(await point(), [2, 639, 0]); await stale('moved'); await id('undoMove').click(); assert.deepEqual(await point(), [2, 403, 120]); assert.equal(await id('undoMove').isDisabled(), true); assert.equal(await save(), plain, 'undone: the same export');
  // Keyboard only: each arrow press is one step and one undo.
  await id('pointNo').focus(); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Tab'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Tab'); await page.keyboard.press('ArrowDown'); assert.deepEqual(await point(), [3, 407, 189]); await stale('nudged');
  for (const want of [[3, 407, 190], [3, 406, 190], [3, 405, 190]]) { await id('undoMove').click(); assert.deepEqual(await point(), want); }
  // The correction itself: only the right arm, one corner at a time, and the build opens at the same pose.
  await save(); await id('scrub').fill('24'); await drag([340, 120], [367, 124]); await drag([340, 145], [367, 170]); const [one, was] = [JSON.parse(await save()), JSON.parse(plain)];
  assert.match(await id('takenStatus').textContent(), /^armR takes (\d+) .*Build before this: 725\.\nPose 25:/); assert.ok(Number((await id('takenStatus').textContent()).match(/takes (\d+)/)[1]) < 200);
  assert.deepEqual(one.regions, { ...demo, armR: { ...demo.armR, polygon: [[367, 124], [403, 120], [405, 190], [366, 194], [367, 170]] } }); assert.deepEqual([one.sourceSHA256, one.assets.still, Object.keys(one)], [was.sourceSHA256, was.assets.still, Object.keys(was)]);
  // Undo outlives a change of piece; adding or removing a point ends it, since the numbers no longer match.
  await role('head'); await id('undoMove').click(); assert.match(await says(), /^armR • 5/); assert.deepEqual(await point(), [5, 340, 145]); await id('undo').click(); assert.equal(await id('undoMove').isDisabled(), true); assert.match(await says(), /^armR • 4/);
  // The other two tools still do what they did, and only that.
  await id('contour').check(); await page.mouse.click(...await css([340, 145])); assert.match(await says(), /5 contour points • pivot 358, 134/); await id('pivot').check(); await page.mouse.click(...await css([360, 136])); assert.match(await says(), /5 contour points • pivot 360, 136/);
  await id('empty').click(); assert.equal(await id('pointNo').isDisabled(), true); await id('move').check(); await drag([340, 145], [350, 150]); assert.match(await says(), /^armR • 0/);
  await id('contour').check(); for (const q of [[300, 100], [400, 100], [350, 160]]) await page.mouse.click(...await css(q)); await id('move').check(); await drag([350, 160], [350, 100]); assert.match(await says(), /flatten.*stays at 350, 160/);
});
test('Still Character Workshop: a finger moves a point, and scrolls everywhere else', { skip }, async t => {
  const ctx = await browser.newContext({ viewport: { width: 700, height: 500 }, hasTouch: true, isMobile: true }), page = await ctx.newPage(); t.after(() => ctx.close());
  await page.goto(pathToFileURL(path.join(ROOT, suite('Moon Still Character Workshop v2'))).href); const id = s => page.locator('#' + s), cdp = await ctx.newCDPSession(page);
  await id('demo').tap(); await page.waitForFunction(() => !document.getElementById('build').disabled); await id('roles').locator('button', { hasText: /^shinR/ }).tap(); await id('move').check(); await id('editor').evaluate(e => e.scrollIntoView({ block: 'center' }));
  const css = q => id('editor').evaluate((e, [x, y]) => { const r = e.getBoundingClientRect(); return { x: r.left + e.clientLeft + x * e.clientWidth / 640, y: r.top + e.clientTop + y * e.clientHeight / 360 }; }, q), top = () => page.evaluate(() => scrollY);
  const swipe = async (a, dx, dy, end = 'touchEnd') => { const p = await css(a); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] }); for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x + dx * i / 8, y: p.y + dy * i / 8 }] }); await cdp.send('Input.dispatchTouchEvent', { type: end, touchPoints: [] }); await page.waitForTimeout(400); };
  const s = await id('editor').evaluate(e => e.clientHeight / 360); let y = await top();
  await swipe([376, 247], 0, -40 * s); assert.equal(await id('pointY').inputValue(), '207'); assert.equal(await top(), y, 'the page holds still under a point');
  await swipe([376, 207], 0, 30 * s, 'touchCancel'); assert.equal(await id('pointY').inputValue(), '207', 'an interrupted finger'); y = await top();
  await swipe([150, 200], 0, -80); assert.ok(await top() > y + 30, 'beside the points the page scrolls'); assert.match(await id('editStatus').textContent(), /^shinR • 4/);
});
