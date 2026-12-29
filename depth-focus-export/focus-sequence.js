'use strict';
// node focus-sequence.js ABS_SOURCE_MOTION.json ABS_CAMERA_PLAN.json ABS_FOCUS_PLAN.json --first N --last M --out ABS_NEW_OUTPUT_PARENT
// Numbered depth-focus PNG frames for later video assembly: the unchanged DepthFocusStudio draw path on the base parallax renderer,
// the Graphic Motion Renderer frame ledger, the prior parallax sequence's numbered-PNG/manifest/incomplete pattern. PNG only.
// All four paths are validated lexically BEFORE any filesystem call (the older safeFile/safeDir could read metadata first).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { pathToFileURL } = require('node:url');
const root = __dirname, CREATOR = path.join(path.dirname(root),'creator-suite'), FD = path.join(CREATOR,'Moon Graphic Depth Focus Studio - TEST'), PS = path.join(CREATOR,'Moon Graphic Parallax Studio - TEST');
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), need = (v, m) => { if (!v) throw Error(m); };
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9]|conin\$|conout\$)(\..*)?$/i, OWN = ['focus-sequence.js', 'frame-ledger.js', 'private-render.html', 'bound-cue-patch.js'];
const BUDGET = Object.freeze({ maxFrames: 240, maxPixels: 120_000_000, maxBytes: 300_000_000, frameMs: 30_000, totalMs: 600_000 });
const worstPng = (W, H) => Math.ceil(H * (W * 4 + 1) * 1.01) + 4096; // shortcut: estimate of an uncompressed RGBA PNG; the ledger enforces actual bytes

// All explicit paths validated lexically before metadata. Approved local user roots only.
function lexical(p,kind){
 need(typeof p==='string'&&p.length>17&&p.length<248&&!/[\x00-\x1f<>"|?*]/.test(p),'Plain bounded path required');
 const q=p.replace(/\//g,'\\');
 need(/^C:\\Users\\jason\\/i.test(q)&&q.indexOf(':',2)<0,'Explicit absolute local C user path required');
 const segs=q.slice(3).split('\\');
 need(segs.every(s=>s&&s!=='.'&&s!=='..'&&!/[. ]$/.test(s)&&!RESERVED.test(s)&&!/^onedrive/i.test(s)&&!/^appdata$/i.test(s)&&!s.startsWith('.')&&!/~[0-9]/.test(s)),'No redirected or excluded path components');
 if(kind==='out')need(!/^C:\\Users\\jason\\api-programs(?:\\|$)/i.test(q),'Output cannot be in installed programs');
 else need(q.toLowerCase().endsWith('.json'),'Expected .json input');
 return q;
}
function canonical(q,kind){
 const pieces=q.slice(3).split('\\');let cur='C:\\';
 for(const seg of pieces){cur=path.win32.join(cur,seg);const st=fs.lstatSync(cur);need(!st.isSymbolicLink()&&fs.realpathSync.native(cur).toLowerCase()===cur.toLowerCase(),'Redirected path component');}
 const st=fs.lstatSync(cur);need(kind==='out'?st.isDirectory():st.isFile()&&st.size>0&&st.size<=1_000_000,'Expected existing output directory or bounded regular JSON');
 return cur;
}
function paths(src,cam,foc,out){
 const lex=[lexical(src,'in'),lexical(cam,'in'),lexical(foc,'in'),lexical(out,'out')];
 const result={src:canonical(lex[0],'in'),cam:canonical(lex[1],'in'),foc:canonical(lex[2],'in'),out:canonical(lex[3],'out')};
 need(new Set([result.src,result.cam,result.foc].map(x=>x.toLowerCase())).size===3,'Select separate source, camera, focus files');return result;
}
function pins(){
 const mp=path.join(CREATOR,'release-manifest.json');need(fs.realpathSync.native(mp).toLowerCase()===mp.toLowerCase(),'Redirected creator manifest');
 const raw=fs.readFileSync(mp);need(sha(raw)==='6bd71c6af947cfff4d2ce2c12aaa056c158d77f46051cc960e434196f216e032','Creator suite revision differs; use its matching installed version');
 const m=JSON.parse(raw),result={creatorManifest:sha(raw)};
 for(const item of m.files){need(typeof item.path==='string'&&item.path.split('/').every(x=>/^[A-Za-z0-9_(). -]+$/.test(x)&&x!=='.'&&x!=='..'&&!x.endsWith('.')&&!x.endsWith(' ')),'Unsafe package member');const f=path.join(CREATOR,...item.path.split('/'));need(fs.realpathSync.native(f).toLowerCase()===f.toLowerCase()&&!fs.lstatSync(f).isSymbolicLink(),'Redirected package member');const bytes=fs.readFileSync(f);need(bytes.length===item.bytes&&sha(bytes)===item.sha256,'Creator dependency changed: '+item.path);result[item.path]=item.sha256;}
 return result;
}
const own=()=>Object.fromEntries(OWN.map(n=>[n,sha(fs.readFileSync(path.join(root,n)))]));
async function launch(){
 const at=process.env.STUDIO_PLAYWRIGHT||'C:/Users/jason/Claude-Plugin-Test/node_modules/playwright';let chromium;
 try{({chromium}=require(at));}catch{need(false,'Playwright was not found at '+at+'. Set STUDIO_PLAYWRIGHT to its folder.');}
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',args:['--disable-gpu','--mute-audio'],timeout:30000});
 try{const ctx=await browser.newContext();const blocked=[];await ctx.route(/^https?:\/\//,r=>{blocked.push(r.request().url());r.abort()});return{browser,ctx,blocked};}catch(e){await browser.close();throw e;}
}
const INT = /^(0|[1-9][0-9]{0,5})$/;
function parseArgs(a) {
  need(Array.isArray(a) && a.length === 9 && !a.slice(0, 3).some(x => String(x).startsWith('--')), 'Usage: node focus-sequence.js SOURCE.json CAMERA_PLAN.json FOCUS_PLAN.json --first N --last M --out EXISTING_OUTPUT_PARENT (all required, no implicit range)');
  const o = {}; for (let i = 3; i < 9; i += 2) { const k = a[i]; need(['--first', '--last', '--out'].includes(k) && !(k in o), 'Unknown or repeated option ' + k); o[k] = a[i + 1]; }
  need(INT.test(o['--first']) && INT.test(o['--last']), 'first/last must be plain non-negative integers');
  return { source: a[0], camera: a[1], focus: a[2], first: Number(o['--first']), last: Number(o['--last']), out: o['--out'] };
}
const parse = raw => require('./bound-cue-patch').parseJSON(new TextDecoder('utf-8', { fatal: true }).decode(raw));
// Everything before any output: paths, pins, hashes, source/camera/focus binding, every-frame focus checks, range, budgets, disk.
async function check(req, budget = BUDGET) {
  const P = paths(req.source, req.camera, req.focus, req.out), pinned = pins(), code = own();
  const S=require(path.join(PS,'parallax-core')),Fc=require(path.join(FD,'focus-core'));
  const raw = { src: fs.readFileSync(P.src), cam: fs.readFileSync(P.cam), foc: fs.readFileSync(P.foc) }, hash = { src: sha(raw.src), cam: sha(raw.cam), foc: sha(raw.foc) };
  const v = await S.verifySource(new Uint8Array(raw.src)), cam = S.compile(v, parse(raw.cam)), focusPlan = parse(raw.foc), x = Fc.compile(v, cam, hash.cam, focusPlan);
  const T = v.motion.totalFrames, W = v.project.scene.width, H = v.project.scene.height, { first, last } = req;
  need(Number.isInteger(first) && Number.isInteger(last) && first >= 0 && last <= T - 1 && first < last, `Range must be contiguous first < last within 0..${T - 1} (at least 2 frames)`);
  const count = last - first + 1, worst = worstPng(W, H) * count;
  need(count <= budget.maxFrames, `Over budget: ${count} frames > ${budget.maxFrames}`);
  need(W * H * count <= budget.maxPixels, `Over budget: ${W * H * count} pixels > ${budget.maxPixels}`);
  need(worst <= budget.maxBytes, `Over budget: worst-case PNG bytes ${worst} > ${budget.maxBytes}`);
  const st = fs.statfsSync(P.out); need(st.bavail * st.bsize >= 2 * worst, 'Not enough free disk space for the worst case');
  return { P, raw, hash, pinned, code, v, cam, focusPlan, x, T, W, H, first, last, count, worst, budget };
}
function timed(p, ms) { let id; return Promise.race([p, new Promise((_, rej) => { id = setTimeout(() => rej(Error('Frame rendering timeout')), ms); })]).finally(() => clearTimeout(id)); }
const json = o => JSON.stringify(o, null, 2) + '\n';

async function render(req, opt = {}) {
  const c = await check(req, opt.budget), { W, H, first, count, x, v } = c, t0 = Date.now();
  const Fc=require(path.join(FD,'focus-core')),Lg=require('./frame-ledger');
  const dir = fs.mkdtempSync(path.join(c.P.out, 'Depth Focus Frames TEST - ')), framesDir = path.join(dir, 'frames'); fs.mkdirSync(framesDir);
  const ledger = Lg.createLedger({ width: W, height: H, totalFrames: count, fps: v.motion.fps, maxBytes: c.budget.maxBytes }), frames = [];
  let browser; const errors = [];
  try {
    fs.writeFileSync(path.join(dir, 'Exact Focus Plan TEST.json'), c.raw.foc, { flag: 'wx' });
    const l = await launch(); browser = l.browser; const page = await l.ctx.newPage(); page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(root, 'private-render.html')).href);
    const b = await timed(page.evaluate(async ({ s, cm, plan }) => {
      const u = q => Uint8Array.from(atob(q), z => z.charCodeAt(0)), cb = u(cm), v = await ParallaxStudio.verifySource(u(s)), cam = ParallaxStudio.compile(v, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(cb)));
      const camSha = await ParallaxStudio.sha(cb), x = DepthFocusStudio.compile(v, cam, camSha, plan);
      window.__fs = { v, x, existing: ParallaxBridge.candidate(v.project, v.motion, 'composite', cam.prepared) }; return { report: x.report, camSha };
    }, { s: c.raw.src.toString('base64'), cm: c.raw.cam.toString('base64'), plan: c.focusPlan }), c.budget.frameMs);
    need(b.camSha === c.hash.cam && JSON.stringify(b.report) === JSON.stringify(x.report), 'Browser and direct focus compile differ');
    let prev = null;
    for (let i = 0; i < count; i++) {
      need(Date.now() - t0 < c.budget.totalMs, 'Overall render time budget expired');
      const f = first + i, q = await timed(page.evaluate(f => {
        const { v, x, existing } = window.__fs, r = DepthFocusStudio.renderComposite(v, x.prepared, f), d = r.canvas.getContext('2d').getImageData(0, 0, r.canvas.width, r.canvas.height).data;
        let lo = 255, hi = 0; for (let k = 3; k < d.length; k += 4) { if (d[k] < lo) lo = d[k]; if (d[k] > hi) hi = d[k]; }
        return { frame: f, width: r.canvas.width, height: r.canvas.height, data: r.data, alphaMin: lo, alphaMax: hi, cameraOnly: existing.renderFrame(f).data };
      }, f), c.budget.frameMs);
      need(q && q.frame === f && q.width === W && q.height === H && typeof q.data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(q.data), 'Invalid browser frame payload at frame ' + f);
      const png = Buffer.from(q.data, 'base64'); need(png.toString('base64') === q.data, 'Non-canonical base64 PNG');
      const e = ledger.record(i, png, q.alphaMin, q.alphaMax), camOnly = sha(Buffer.from(q.cameraOnly, 'base64')), row = x.report.perFrame[f];
      fs.writeFileSync(path.join(framesDir, e.name), png, { flag: 'wx' });
      need(row.blurredLayers || e.sha256 === camOnly, 'Frame ' + f + ': zero blur must match camera-only image');
      frames.push({ index: i, name: e.name, originalFrame: f, bytes: e.bytes, sha256: e.sha256, alphaMin: e.alphaMin, alphaMax: e.alphaMax,
        review: { focusEnabled: row.focusEnabled, blurredLayers: row.blurredLayers, radii: row.layers.map(z => ({ id: z.id, raw: z.rawRadius, effective: z.effectiveRadius })),
          cameraOnlySHA256: camOnly, sameAsCameraOnly: e.sha256 === camOnly, blurRequestedButPixelIdentical: Boolean(row.blurredLayers && e.sha256===camOnly), transparent: e.alphaMin < 255, sameAsPrevious: prev === e.sha256 } });
      prev = e.sha256;
      if (opt.afterFrame) opt.afterFrame(i);
    }
    const sealed = ledger.seal(); // refuses unless every frame of the range was recorded in order
    const names = fs.readdirSync(framesDir).sort(); need(JSON.stringify(names) === JSON.stringify(frames.map(q => q.name)), 'Frame folder holds unexpected files');
    for (const q of frames) { // re-read, re-hash and decode every written file before calling anything complete
      const bb = fs.readFileSync(path.join(framesDir, q.name)), info = Lg.inspectPng(bb);
      need(sha(bb) === q.sha256 && bb.length === q.bytes && info.width === W && info.height === H, 'Written frame does not verify: ' + q.name);
      const d = await timed(page.evaluate(async b64 => { const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), z => z.charCodeAt(0))], { type: 'image/png' })); const r = [bm.width, bm.height]; bm.close(); return r; }, bb.toString('base64')), c.budget.frameMs);
      need(d[0] === W && d[1] === H, 'Decoded dimensions differ: ' + q.name); q.decoded = { width: d[0], height: d[1] };
    }
    need(!errors.length && !l.blocked.length, 'Headless page errors or attempted external requests');
    await browser.close(); browser = null;
    need(sha(fs.readFileSync(path.join(dir,'Exact Focus Plan TEST.json')))===c.hash.foc,'Exported focus plan changed');
    need(['src', 'cam', 'foc'].every(k => sha(fs.readFileSync(c.P[k])) === c.hash[k]) && JSON.stringify(pins()) === JSON.stringify(c.pinned) && JSON.stringify(own()) === JSON.stringify(c.code), 'Input or code changed during rendering');
    const manifest = { schemaVersion: 1, kind: 'moon-graphic-depth-focus-frame-sequence-test', approved: false, requiresReview:true, complete: true, externalCalls:0,
      source: { sha256: c.hash.src, revisionSha256: v.revisionSha256 }, cameraPlanSha256: c.hash.cam, focusPlanSha256: c.hash.foc, codeSHA256: c.code, dependencySHA256: c.pinned,
      fps: v.motion.fps, sourceFrames: c.T, width: W, height: H, part: 'composite with depth focus', range: { first: c.first, last: c.last, count },
      naming: 'frames/frame-NNNNNN.png, index 0 = original frame ' + c.first, totalBytes: sealed.totalBytes, allOpaque: sealed.allOpaque,
      budget: { ...c.budget, worstCaseBytes: c.worst, focusStudio: Fc.BUDGET, focusBlurPixelWork: x.report.blurPixelWork },
      renderer: 'unchanged DepthFocusStudio.renderComposite on the parallax camera scene; camera-only via the base bridge onto the unchanged GraphicFrameRenderer; headless Edge --disable-gpu',
      movieRendered: false, frames };
    fs.writeFileSync(path.join(dir, 'Frame Sequence Manifest TEST.json'), json(manifest), { flag: 'wx' });
    return { dir, manifest };
  } catch (e) {
    try { fs.writeFileSync(path.join(dir, 'INCOMPLETE - NOT FOR USE TEST.json'), json({ schemaVersion: 1, kind: 'moon-graphic-depth-focus-frame-sequence-incomplete-test', approved: false, complete: false,
      source: { sha256: c.hash.src, revisionSha256: v.revisionSha256 }, cameraPlanSha256: c.hash.cam, focusPlanSha256: c.hash.foc, range: { first: c.first, last: c.last, count },
      recordedFrames: ledger.count(), frames, error: String(e.message).slice(0, 4000) }), { flag: 'wx' }); } catch (_) {}
    throw e;
  } finally { if (browser) await browser.close(); }
}
if (require.main === module) Promise.resolve().then(() => render(parseArgs(process.argv.slice(2)))).then(r => console.log(JSON.stringify({ dir: r.dir, range: r.manifest.range, totalBytes: r.manifest.totalBytes, complete: r.manifest.complete }, null, 2))).catch(e => { console.error('Not completed: ' + e.message); process.exitCode = 2; });
module.exports = { parseArgs, lexical, paths, check, render, launch, BUDGET };
