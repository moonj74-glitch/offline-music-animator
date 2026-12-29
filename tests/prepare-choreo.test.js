'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const root = String.raw`C:\Users\jason`, app = path.join(__dirname,'..'), suite = path.join(app,'creator-suite');
const S = require(path.join(suite,'Moon Still Character Workshop v2 - TEST','still-core'));
const L = require(path.join(suite,'Moon Still Character Workshop v2 - TEST','layer-partition'));
const C = require(path.join(suite,'Moon Still Cutout Choreography Studio - TEST','choreo-core'));
const PNG = require('../studio/lib/png');
const cli = path.join(suite,'Moon Still Cutout Choreography Studio - TEST','prepare-choreo.js'), {prepare} = require(cli);
const sha = b => crypto.createHash('sha256').update(b).digest('hex'), skip = !fs.existsSync(root) && 'needs the local folder';
const {W,H} = S, copy = o => JSON.parse(JSON.stringify(o)), bytes = o => Buffer.from(JSON.stringify(o,null,2)+'\n');

function rgbaPng(px,w=W,h=H) {
  const part = (t,d) => { const b = Buffer.concat([Buffer.from(t,'latin1'),d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([n,b,c]); };
  const head = Buffer.alloc(13), raw = Buffer.alloc(h*(w*4+1)); head.writeUInt32BE(w); head.writeUInt32BE(h,4); head[8] = 8; head[9] = 6;
  for (let y = 0; y < h; y++) raw.set(px.subarray(y*w*4,(y+1)*w*4),y*(w*4+1)+1);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),part('IHDR',head),part('IDAT',zlib.deflateSync(raw)),part('IEND',Buffer.alloc(0))]);
}
const inside = (p,x,y) => { let on = false; for (let i = 0, j = p.length-1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0]) on = !on; return on; };
// A made-up character: every pixel inside the workshop's own sample contours, cut up by the workshop's own code.
const RECIPE = (() => {
  const regions = S.demo(), source = new Uint8ClampedArray(W*H*4), plate = Buffer.alloc(W*H*3,60), still = Buffer.from(plate);
  const roles = S.order.map(name => { const coverage = new Uint8ClampedArray(W*H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(regions[name].polygon,x+.5,y+.5)) { const i = y*W+x; coverage[i] = 255; source.set([x&255,y&255,90,255],i*4); still.set([x&255,y&255,90],i*3); }
    return {name,parent:S.nodes[name].parent||null,pivot:regions[name].pivot,coverage,padRadius:name === 'armL' ? 8 : 0}; });
  const cut = L.partition(source,W,H,roles,'nearest'), assets = {plate:PNG.encodeRgb(W,H,plate).toString('base64'),still:PNG.encodeRgb(W,H,still).toString('base64')};
  S.order.forEach((n,i) => { assets[n] = rgbaPng(cut.layers[i] || cut.layers[n]).toString('base64'); });
  return {schemaVersion:2,kind:'moon-still-rig-v2-test-recipe',approved:false,sourceSHA256:sha(Buffer.from('made up')),settings:S.defaults(),regions,assets,
    partition:{method:'nearest',padRadii:Object.fromEntries(S.ids.map(n => [n,n === 'armL' ? 8 : 0]))},report:cut.report};
})();
const planFor = (recipe,words = 'wave for 1 second; nod for 1 second') => bytes(C.makePlan(sha(bytes(recipe)),recipe,C.parseDirections(words),24,.25));
const both = (change = () => {},words) => { const r = copy(RECIPE); change(r); return [bytes(r),planFor(r,words)]; };

test('every frame of the prepared scene is the pose the studio compiles, on the same clock', () => {
  const [r,p] = both(), {files,report} = prepare(r,p), scene = JSON.parse(files['scene-project.json']), rig = scene.scenes[0].rig;
  const done = C.compile(JSON.parse(r),sha(r),JSON.parse(p));
  assert.equal(scene.frames,48); assert.equal(scene.fps,24); assert.equal(rig.nodes.armR.keys.length,50); // one key a frame and one at each end
  done.poses.forEach((pose,f) => { for (const n of S.ids) assert.deepEqual(rig.nodes[n].keys[f+1],[(f+.5)/48,n === 'body' ? pose.x+0 : 0,n === 'body' ? pose.y+0 : 0,pose[n]+0]); });
  for (const n of S.ids) assert.deepEqual(rig.nodes[n].pivot,[RECIPE.regions[n].pivot[0]/W,RECIPE.regions[n].pivot[1]/H]);
  const hand = f => { const m = S.world(done.poses[f],RECIPE.regions).foreR; return [m[0]*387+m[2]*229+m[4],m[1]*387+m[3]*229+m[5]]; };
  assert.ok(Math.hypot(hand(0)[0]-hand(18)[0],hand(0)[1]-hand(18)[1]) > 20,'the waving hand travels');
  assert.ok(report.distinctPoses > 20); assert.equal(report.approved,false); assert.equal(report.movie,false);
  assert.equal(report.recipeSHA256,sha(r)); assert.equal(report.planSHA256,sha(p));
  for (const [n,h] of Object.entries(report.files)) assert.equal(sha(files[n]),h,n);
  for (const l of scene.scenes[0].layers) assert.equal(files[l.image].toString('base64'),RECIPE.assets[l.name]);
  assert.deepEqual(scene.scenes[0].layers.map(l => l.name),S.order);
});

test('nothing is prepared from a wrong, damaged or motionless input', () => {
  const [r,p] = both(), edited = Buffer.concat([r,Buffer.from(' ')]);
  assert.throws(() => prepare(edited,p),/SHA mismatch/);
  assert.throws(() => prepare(r,Buffer.from('{')),/JSON/);
  assert.throws(() => prepare(r,Buffer.from([255,254])),/encoded|valid/);
  const plan = JSON.parse(p); plan.clips[0].seconds = 2; assert.throws(() => prepare(r,bytes(plan)),/does not match the clip list/);
  assert.throws(() => prepare(...both(() => {},Array(3).fill('walk for 8 seconds').join('; '))),/480 frames/);
  assert.throws(() => prepare(...both(() => {},'wave for 1 second, energy 0, travel 0.1')),/No joint moves/);
  assert.throws(() => prepare(...both(x => { x.assets.head = rgbaPng(new Uint8Array(64*64*4).fill(9),64,64).toString('base64'); })),/head: picture must be 640 x 360/);
  assert.throws(() => prepare(...both(x => { x.assets.head = x.assets.body; })),/head: the piece has \d+ visible pixels/);
  assert.throws(() => prepare(...both(x => { x.assets.head = x.assets.still; })),/head: PNG: an alpha channel is required/);
  assert.throws(() => prepare(...both(x => { x.assets.plate = x.assets.head; })),/plate: PNG: transparent/);
  assert.throws(() => prepare(...both(x => { const b = Buffer.from(x.assets.foreL,'base64'); b[b.length-20] ^= 1; x.assets.foreL = b.toString('base64'); })),/foreL: PNG: CRC/);
  assert.throws(() => prepare(...both(x => { x.assets.foreL += '\n'; })),/foreL: not a plain base64/);
});

test('the command writes one finished folder, replaces nothing and cannot pass for a still',{skip},t => {
  const dir = fs.mkdtempSync(path.join(root,'prepare-test-')); t.after(() => fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  const at = n => path.join(dir,n), run = (...a) => spawnSync(process.execPath,a,{windowsHide:true,encoding:'utf8',cwd:dir,timeout:60000}), [r,p] = both();
  fs.writeFileSync(at('r.json'),r); fs.writeFileSync(at('p.json'),p);
  const ok = run(cli,'r.json','p.json','out'); assert.equal(ok.status,0,ok.stderr); assert.match(ok.stdout,/Prepared 48 frames.*\nUnapproved TEST\. No movie/);
  const listed = JSON.parse(fs.readFileSync(at('out/Receipt.json'))).files;
  assert.deepEqual(fs.readdirSync(at('out')).sort(),[...Object.keys(listed),'Receipt.json'].sort());
  for (const [n,h] of Object.entries(listed)) assert.equal(sha(fs.readFileSync(at('out/'+n))),h);
  const before = sha(fs.readFileSync(at('out/Receipt.json'))), again = run(cli,'r.json','p.json','out');
  assert.equal(again.status,1); assert.match(again.stderr,/NOT PREPARED: .*already exists/); assert.equal(sha(fs.readFileSync(at('out/Receipt.json'))),before);
  fs.writeFileSync(at('bad.json'),p.toString().replace('"approved": false','"approved": true')); fs.writeFileSync(at('big.json'),Buffer.alloc(64001,32));
  for (const a of [['r.json','bad.json','x'],['r.json','big.json','x'],['r.json','none.json','x'],['r.json','p.json','OneDrive'],['r.json','p.json']]) { const q = run(cli,...a); assert.equal(q.status,1); assert.match(q.stderr,/^NOT PREPARED: /); }
  // A write that fails half way leaves nothing.
  fs.writeFileSync(at('full.js'),`const fs=require('fs'),w=fs.writeFileSync;let n=0;fs.writeFileSync=(...a)=>{if(++n>5)throw Error('disk full');return w(...a)};`);
  const full = run('-r',at('full.js'),cli,'r.json','p.json','x'); assert.equal(full.status,1); assert.match(full.stderr,/disk full/);
  assert.deepEqual(fs.readdirSync(dir).sort(),['bad.json','big.json','full.js','out','p.json','r.json']);
  assert.ok(fs.readFileSync(at('r.json')).equals(r) && fs.readFileSync(at('p.json')).equals(p));
  // Even with a song added, the scene renderer says no.
  const scene = JSON.parse(fs.readFileSync(at('out/scene-project.json'))), wav = Buffer.alloc(44+96000); wav.write('RIFF'); wav.writeUInt32LE(96036,4); wav.write('WAVEfmt ',8); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22); wav.writeUInt32LE(24000,24); wav.writeUInt32LE(48000,28); wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(96000,40);
  fs.writeFileSync(at('s.wav'),wav); fs.writeFileSync(at('scene.json'),bytes({...scene,audio:at('s.wav')}));
  const film = run(path.join(app,'music-video.js'),'scene',at('scene.json'),at('film.mp4'),'--run');
  assert.notEqual(film.status,0); assert.match(film.stderr+film.stdout,/needs one image or video/); assert.ok(!fs.existsSync(at('film.mp4')));
});

const draw = path.join(path.dirname(cli),'render-choreo.js'), edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const noPage = skip || !fs.existsSync(edge) && 'needs Microsoft Edge' || !fs.existsSync(process.env.STUDIO_PLAYWRIGHT || 'C:/Users/jason/Claude-Plugin-Test/node_modules/playwright') && 'needs Playwright';
// Two pieces with a soft outer edge and see-through pixels right on their shared edge.
test('tucking under copies only solid pixels a higher piece hides, and the still stays exact', () => {
  const w = 40, h = 30, source = new Uint8ClampedArray(w*h*4), alpha = (x,y) => x < 2 || x > 37 || y < 2 || y > 27 ? 0 : x === 2 || x === 37 || y === 2 || y === 27 ? 90 : x === 20 && y > 9 && y < 14 ? 128 : 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) source.set([x*6,y*8,40,alpha(x,y)],(y*w+x)*4);
  const role = (name,parent,x0,x1,padRadius) => ({name,parent,pivot:[20,15],padRadius,coverage:Uint8ClampedArray.from({length:w*h},(_,p) => p%w >= x0 && p%w < x1 ? 255 : 0)});
  const roles = (pad = 0) => [role('low','high',0,20,pad),role('high',null,20,40,0)], cut = (u,pad) => L.partition(source,w,h,roles(pad),'frontmost',u), off = cut(0), on = cut(1);
  assert.deepEqual(off,L.partition(source,w,h,roles(),'frontmost'),'off is what it always was'); assert.ok(!('underPixels' in off.report));
  assert.deepEqual(on.report.underByRole,{low:20,high:0}); assert.equal(on.report.underPixels,20); assert.equal(on.report.distinctUnder,20); // rows 3-26 are solid, less the four see-through ones
  assert.deepEqual(on.layers.high,off.layers.high); assert.equal(on.report.restMismatches,0); assert.equal(on.report.alphaOutsideSource,0);
  for (let p = 0; p < w*h; p++) { const a = on.layers.low[p*4+3], b = off.layers.low[p*4+3], x = p%w, y = p/w|0; if (a === b) continue; assert.equal(x,20); assert.ok(y > 2 && y < 27 && (y < 10 || y > 13)); assert.deepEqual([...on.layers.low.slice(p*4,p*4+4)],[...source.slice(p*4,p*4+4)]); assert.equal(on.layers.high[p*4+3],255); }
  const both = cut(1,6), n = both.layers.low.filter((v,i) => i%4 === 3 && v).length; assert.ok(both.report.padPixels > 0); assert.equal(n,both.report.primaryByRole.low+both.report.padByRole.low+both.report.underByRole.low,'no pixel is counted twice');
  assert.throws(() => cut(2),/Underlap must be 0 or 1/);
  const tall = 1000, wide = new Uint8ClampedArray(40*tall*4).fill(255), comb = odd => ({name:odd ? 'b' : 'a',parent:null,pivot:[1,1],padRadius:0,coverage:Uint8ClampedArray.from({length:40*tall},(_,p) => (p%40)%2 === odd ? 255 : 0)});
  assert.throws(() => L.partition(wide,40,tall,[comb(0),comb(1)],'frontmost',1),/more than 4096 underlap pixels/);
  assert.deepEqual(L.taken(off,w,h,roles()),{}); const wideHigh = roles(); wideHigh[0].parent = null; wideHigh[1].parent = 'low'; wideHigh[1].coverage = wideHigh[1].coverage.map((_,p) => p%w >= 8 ? 255 : 0); assert.ok(L.taken(L.partition(source,w,h,wideHigh,'frontmost'),w,h,wideHigh).high > 0,'an outline that takes the neighbor is named');
});

test('a tucked recipe prepares on the same clock and poses; a wrong one is refused', () => {
  const r = copy(RECIPE), source = new Uint8ClampedArray(W*H*4), roles = S.order.map(name => { const coverage = new Uint8ClampedArray(W*H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(r.regions[name].polygon,x+.5,y+.5)) { const i = y*W+x; coverage[i] = 255; source.set([x&255,y&255,90,255],i*4); } return {name,parent:S.nodes[name].parent||null,pivot:r.regions[name].pivot,coverage,padRadius:name === 'armL' ? 8 : 0}; });
  const cut = L.partition(source,W,H,roles,'nearest',1); S.order.forEach(n => { r.assets[n] = rgbaPng(cut.layers[n]).toString('base64'); }); r.partition.underlap = 1; r.report = cut.report; assert.ok(cut.report.underPixels > 100);
  const old = prepare(...both()), now = prepare(bytes(r),planFor(r)), rig = f => JSON.parse(f.files['scene-project.json']).scenes[0].rig;
  assert.deepEqual(rig(now),rig(old)); assert.deepEqual(now.report.clock,old.report.clock); assert.deepEqual(now.files['still.png'],old.files['still.png']);
  const bad = (change,why) => { const q = copy(r); change(q); assert.throws(() => prepare(bytes(q),planFor(q)),why); };
  for (const change of [q => { q.partition.underlap = 0; },q => { q.partition.underlap = 2; },q => { delete q.partition.underlap; },q => { delete q.report.underByRole; },q => { q.report.underByRole.body++; },q => { q.report.underByRole.foreR++; q.report.underPixels++; }]) bad(change,/partition|padding|underlap/i);
  const q = copy(r); q.report.underByRole.body++; q.report.underPixels++; assert.throws(() => prepare(bytes(q),planFor(q)),/body: the piece has .* visible pixels, but the recipe reports/);
  const plain = copy(RECIPE); plain.report.underPixels = 0; assert.throws(() => prepare(bytes(plain),planFor(RECIPE)),/partition report/);
});

test('a prepared folder becomes one picture a frame, each showing its own pose',{skip:noPage},t => {
  const dir = fs.mkdtempSync(path.join(root,'prepare-test-')); t.after(() => fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  const at = n => path.join(dir,n), run = (...a) => spawnSync(process.execPath,a,{windowsHide:true,encoding:'utf8',cwd:dir,timeout:120000}), [r,p] = both();
  const no = (args,why) => { const q = run(draw,...args); assert.equal(q.status,1); assert.match(q.stderr,why); assert.ok(!fs.existsSync(at('x')),'nothing is left'); };
  fs.writeFileSync(at('r.json'),r); fs.writeFileSync(at('p.json'),p); assert.equal(run(cli,'r.json','p.json','prep').status,0);
  const all = () => fs.readdirSync(at('prep')).map(n => n+sha(fs.readFileSync(at('prep/'+n)))).join(), before = all();
  const ok = run(draw,'prep','pics'); assert.equal(ok.status,0,ok.stderr); assert.equal(all(),before,'the prepared folder is only read');
  assert.deepEqual(fs.readdirSync(at('pics')).sort(),['Picture Sequence Manifest TEST.json','frames']);
  const m = JSON.parse(fs.readFileSync(at('pics/Picture Sequence Manifest TEST.json'))), poses = C.compile(JSON.parse(r),sha(r),JSON.parse(p)).poses;
  assert.equal(m.frames.length,48); assert.equal(fs.readdirSync(at('pics/frames')).length,48); assert.deepEqual([m.approved,m.requiresReview,m.complete,m.movie],[false,true,true,false]);
  assert.deepEqual(m.clock,{fps:24,frames:48,seconds:2,rule:'picture i is shown from i / fps to (i + 1) / fps'}); assert.ok(m.distinctPictures > 20);
  // The right hand is drawn last, so nothing covers it. Its made-up colour says where in the still each point came from.
  for (const f of [0,12,18,30,47]) {
    const png = fs.readFileSync(at('pics/frames/'+m.frames[f].name)), {bgr} = PNG.decode(png), a = S.world(poses[f],RECIPE.regions).foreR; assert.equal(sha(png),m.frames[f].sha256); assert.equal(m.frames[f].seconds,f/24);
    for (const [x,y] of [[380,200],[390,215],[398,205]]) { const i = (Math.round(a[1]*x+a[3]*y+a[5])*W+Math.round(a[0]*x+a[2]*y+a[4]))*3; assert.ok(Math.abs(bgr[i+2]-(x&255)) < 4 && Math.abs(bgr[i+1]-y) < 4 && Math.abs(bgr[i]-90) < 4,`frame ${f}: the hand is where its pose puts it`); }
  }
  const again = run(draw,'prep','pics'); assert.equal(again.status,1); assert.match(again.stderr,/exist/i);
  no(['prep','prep/x'],/outside the prepared one/);
  // Anything changed in the prepared folder is refused.
  const put = (n,b) => { const old = fs.existsSync(at('prep/'+n)) && fs.readFileSync(at('prep/'+n)); fs.writeFileSync(at('prep/'+n),b); no(['prep','x'],/not what the recipe and plan produce|missing or extra|SHA mismatch/); if (old) fs.writeFileSync(at('prep/'+n),old); else fs.unlinkSync(at('prep/'+n)); };
  put('layer-08-head.png',fs.readFileSync(at('prep/layer-07-body.png'))); put('extra.png',r); put('recipe.json',bytes({...RECIPE,sourceSHA256:sha(r)}));
  const s = JSON.parse(fs.readFileSync(at('prep/scene-project.json'))); s.scenes[0].rig.nodes.head.keys[5][3] += 1; put('scene-project.json',bytes(s));
  const c = JSON.parse(fs.readFileSync(at('prep/Receipt.json'))); c.approved = true; put('Receipt.json',bytes(c)); assert.equal(all(),before);
  // Stopped half way: no manifest, and the folder says so.
  fs.writeFileSync(at('full.js'),`const fs=require('fs'),w=fs.writeFileSync;fs.writeFileSync=(p,...a)=>{if(/frame-000005/.test(p))throw Error('disk full');return w(p,...a)};`);
  const full = run('-r',at('full.js'),draw,'prep','half'); assert.equal(full.status,1); assert.match(full.stderr,/NOT COMPLETE: disk full/);
  assert.deepEqual(fs.readdirSync(at('half')).sort(),['INCOMPLETE - NOT FOR USE.json','frames']); assert.equal(JSON.parse(fs.readFileSync(at('half/INCOMPLETE - NOT FOR USE.json'))).written,5);
  // The finished list and the incomplete mark never stand together, whatever fails at the very end.
  const MARK = 'INCOMPLETE - NOT FOR USE.json', LIST = 'Picture Sequence Manifest TEST.json'; fs.writeFileSync(at('short.json'),planFor(RECIPE,'wave for 0.5 seconds')); assert.equal(run(cli,'r.json','short.json','prep3').status,0);
  const fault = (name,code) => { fs.writeFileSync(at(name+'.js'),`const fs=require('fs');${code}`); const q = run('-r',at(name+'.js'),draw,'prep3',name); return {...q,files:fs.readdirSync(at(name)).sort()}; };
  for (const [name,code,left] of [
    ['mark-stays',`const u=fs.unlinkSync;fs.unlinkSync=p=>{if(/INCOMPLETE/.test(p))throw Error('EPERM');return u(p)};`,[MARK,'frames']],
    ['list-cut-short',`const w=fs.writeFileSync;fs.writeFileSync=(p,d,o)=>{if(/incomplete\\.mp4/.test(p)){w(p,d.slice(0,99),o);throw Error('cut short')}return w(p,d,o)};`,[MARK,'frames']],
    ['name-taken',`const l=fs.linkSync;fs.linkSync=(a,b)=>{fs.writeFileSync(b,'someone else');return l(a,b)};`,[MARK,LIST,'frames']]]) {
    const q = fault(name,code); assert.equal(q.status,1,name); assert.match(q.stderr,/NOT COMPLETE: /); assert.deepEqual(q.files,left,name); const k = JSON.parse(fs.readFileSync(at(name+'/'+MARK))); assert.equal(k.complete,false); assert.equal(k.written,12); assert.ok(k.error,name);
  }
  assert.equal(fs.readFileSync(at('name-taken/'+LIST),'utf8'),'someone else');
  // Once the list is out, trouble while tidying up does not turn success into failure.
  const late = fault('late',`const r=fs.rmSync;fs.rmSync=(p,o)=>{if(/animator-TEST/.test(p))throw Error('busy');return r(p,o)};const c=require(process.env.STUDIO_PLAYWRIGHT||'C:/Users/jason/Claude-Plugin-Test/node_modules/playwright').chromium,g=c.launch;c.launch=async(...a)=>{const b=await g.apply(c,a),x=b.close.bind(b);b.close=async()=>{await x();throw Error('close failed')};return b};`);
  assert.equal(late.status,0,late.stderr); assert.match(late.stderr,/Check staging folder/); assert.ok(late.files.includes(LIST) && !late.files.includes(MARK)); assert.equal(JSON.parse(fs.readFileSync(at('late/'+LIST))).frames.length,12);
  fs.writeFileSync(at('long.json'),planFor(RECIPE,'walk for 8 seconds; run for 4 seconds')); assert.equal(run(cli,'r.json','long.json','prep2').status,0);
  // Past 240 pictures: one count, one clock and one size budget across both batches.
  const long = run(draw,'prep2','long'); assert.equal(long.status,0,long.stderr); const n = JSON.parse(fs.readFileSync(at('long/'+LIST))), want = C.compile(JSON.parse(r),sha(r),JSON.parse(fs.readFileSync(at('long.json'))));
  assert.equal(n.frames.length,288); assert.deepEqual(fs.readdirSync(at('long/frames')).sort(),n.frames.map(x => x.name)); assert.equal(n.totalBytes,n.frames.reduce((a,x) => a+x.bytes,0)); assert.equal(n.clock.seconds,12);
  n.frames.forEach((x,i) => { assert.deepEqual([x.index,x.name,x.seconds],[i,'frame-'+String(i).padStart(6,'0')+'.png',i/24]); assert.deepEqual(x.pose,JSON.parse(JSON.stringify(want.poses[i]))); assert.equal(x.action,want.segments.find(s => i >= s.start && i < s.end).action); assert.equal(sha(fs.readFileSync(at('long/frames/'+x.name))),x.sha256); });
  const stop = (name,code,why,written) => { fs.writeFileSync(at(name+'.js'),code); const q = run('-r',at(name+'.js'),draw,'prep2',name); assert.equal(q.status,1); assert.match(q.stderr,why); assert.deepEqual(fs.readdirSync(at(name)).sort(),[MARK,'frames']); assert.equal(JSON.parse(fs.readFileSync(at(name+'/'+MARK))).written,written); };
  stop('second-batch',`const fs=require('fs'),w=fs.writeFileSync;fs.writeFileSync=(p,...a)=>{if(/frame-000250/.test(p))throw Error('disk full');return w(p,...a)};`,/disk full/,250);
  const room = n.frames.slice(0,260).reduce((a,x) => a+x.bytes,0); // room for 260 pictures: the first batch fits, the second does not
  stop('too-big',`const L=require(${JSON.stringify(path.join(app,'depth-focus-export','frame-ledger.js'))}),c=L.createLedger;L.createLedger=s=>c({...s,maxBytes:s.maxBytes-300000000+${room}});`,/aggregate maxBytes exceeded/,260);
});

const movie = path.join(path.dirname(cli),'preview-choreo.js'), BIN = 'C:/Users/jason/scoop/apps/ffmpeg-shared/current/bin/', noMovie = noPage || !fs.existsSync(BIN+'ffmpeg.exe') && 'needs FFmpeg';
test('finished pictures become a silent movie of the same frames, or no movie at all',{skip:noMovie},t => {
  const dir = fs.mkdtempSync(path.join(root,'prepare-test-')); t.after(() => fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  const at = n => path.join(dir,n), run = (...a) => spawnSync(process.execPath,a,{windowsHide:true,encoding:'utf8',cwd:dir,timeout:120000}), r = bytes(RECIPE), read = n => JSON.parse(fs.readFileSync(at(n)));
  const LIST = 'Picture Sequence Manifest TEST.json', NOTE = 'Preview Receipt TEST.json', FILM = 'UNAPPROVED silent preview TEST.mp4'; fs.writeFileSync(at('r.json'),r);
  for (const fps of [24,25,30]) {
    fs.writeFileSync(at('p.json'),bytes(C.makePlan(sha(r),RECIPE,C.parseDirections('wave for 1 second'),fps,.25))); assert.equal(run(cli,'r.json','p.json','prep'+fps).status,0); assert.equal(run(draw,'prep'+fps,'pics'+fps).status,0);
    const q = run(movie,'prep'+fps,'pics'+fps,'film'+fps); assert.equal(q.status,0,q.stderr); assert.deepEqual(fs.readdirSync(at('film'+fps)).sort(),[NOTE,FILM]);
    const n = read(`film${fps}/${NOTE}`), list = read(`pics${fps}/${LIST}`), film = at(`film${fps}/${FILM}`);
    assert.deepEqual([n.approved,n.requiresReview,n.sound,n.movie.fps,n.movie.frames,n.movie.seconds],[false,true,false,fps,fps,1]); assert.equal(n.movie.sha256,sha(fs.readFileSync(film))); assert.equal(n.pictureListSHA256,sha(fs.readFileSync(at(`pics${fps}/${LIST}`))));
    assert.deepEqual(n.warnings,list.warnings); assert.ok(n.distinctPictures > fps/2); assert.equal(n.comparedWithPictures.framesCompared,fps); assert.equal(n.underlapPixels,0);
    const s = JSON.parse(spawnSync(BIN+'ffprobe.exe',['-v','error','-count_frames','-show_entries','stream=codec_type,codec_name,avg_frame_rate,nb_read_frames,width,height,duration','-of','json',film],{encoding:'utf8',windowsHide:true}).stdout).streams;
    assert.deepEqual(s,[{codec_name:'h264',codec_type:'video',width:W,height:H,avg_frame_rate:fps+'/1',duration:'1.000000',nb_read_frames:String(fps)}]);
  }
  const all = () => ['prep24','pics24','pics24/frames'].flatMap(d => fs.readdirSync(at(d)).filter(n => n !== 'frames').map(n => n+sha(fs.readFileSync(at(d+'/'+n))))).join(), before = all(), here = fs.readdirSync(dir).length;
  const refused = (q,why) => { assert.equal(q.status,1,String(why)); assert.match(q.stderr,why); assert.ok(!fs.existsSync(at('x'))); assert.ok(!fs.readdirSync(dir).some(n => n.startsWith('.animator')),'nothing is left behind'); }, no = why => refused(run(movie,'prep24','pics24','x'),why);
  refused(run(movie,'prep24','pics24','film24'),/already exists/); refused(run(movie,'prep24','pics24','r.json'),/already exists/); assert.ok(fs.readFileSync(at('r.json')).equals(r)); refused(run(movie,'prep24','pics24','pics24/x'),/outside the other two/); refused(run(movie,'prep25','pics24','x'),/missing or extra|not the picture|wrong about/);
  // Whatever is wrong with the pictures or their list, there is no movie.
  const frame = n => at('pics24/frames/frame-0000'+n+'.png'), a = fs.readFileSync(frame('03')), b = fs.readFileSync(frame('09')), listed = fs.readFileSync(at('pics24/'+LIST)); assert.ok(!a.equals(b));
  fs.renameSync(frame('03'),at('aside')); no(/missing or extra/); fs.renameSync(at('aside'),frame('03'));
  fs.writeFileSync(frame('03'),b); no(/frame-000003.png is not the picture in the list/); fs.writeFileSync(frame('09'),a); no(/frame-000003/); fs.writeFileSync(frame('03'),a); fs.writeFileSync(frame('09'),b);
  fs.writeFileSync(at('pics24/frames/frame-000024.png'),a); no(/missing or extra/); fs.unlinkSync(at('pics24/frames/frame-000024.png'));
  fs.writeFileSync(at('pics24/INCOMPLETE - NOT FOR USE.json'),'{}'); no(/not finished/); fs.unlinkSync(at('pics24/INCOMPLETE - NOT FOR USE.json')); fs.renameSync(at('pics24/'+LIST),at('aside')); no(/not finished/); fs.renameSync(at('aside'),at('pics24/'+LIST));
  for (const [change,why] of [[m => { m.approved = true; },/about approved/],[m => { m.complete = false; },/about complete/],[m => { m.clock.fps = 30; },/about clock/],[m => { m.preparedReceiptSHA256 = sha(a); },/about preparedReceipt/],[m => { m.distinctPictures++; },/about distinct/],
    [m => { m.frames[4].seconds = .5; },/frame-000004/],[m => { m.frames[4].pose.armR++; },/frame-000004/],[m => { m.frames.reverse(); },/frame-000000/],[m => { m.frames.push(m.frames[0]); },/lost a frame/],[m => { m.warnings = []; },/lost a frame or a warning/],[m => { m.seams.joints[0].worstUncovered.count = 9; m.warnings = m.warnings.filter(w => !w.startsWith(m.seams.joints[0].joint+': ')); },/gap warning/]]) {
    const m = JSON.parse(listed); change(m); fs.writeFileSync(at('pics24/'+LIST),bytes(m)); no(why); }
  // A picture and its entry changed together still has to be a whole, opaque 640 x 360 picture.
  for (const png of [a.subarray(0,a.length-30),rgbaPng(new Uint8Array(W*H*4)),PNG.encodeRgb(320,320,Buffer.alloc(320*320*3))]) { const m = JSON.parse(listed); Object.assign(m.frames[3],{bytes:png.length,sha256:sha(png)}); m.frames[3].sameAsPrevious = false; fs.writeFileSync(at('pics24/'+LIST),bytes(m)); fs.writeFileSync(frame('03'),png); no(/PNG: |wrong size/); }
  fs.writeFileSync(frame('03'),a); fs.writeFileSync(at('pics24/'+LIST),listed); assert.equal(all(),before);
  // Trouble on the way: reading, encoding, a movie that is not the pictures, pictures that change meanwhile, and the very last step.
  const spawn = body => `const c=require('child_process'),s=c.spawnSync;c.spawnSync=(e,a,o)=>{const enc=a.includes('libx264');${body};return s(e,a,o)};`, cut = `const cut=b=>{const l=[];let i=0;for(;;){const n=b.indexOf(Buffer.from([137,80,78,71]),i+4);if(n<0){l.push(b.subarray(i));return l}l.push(b.subarray(i,n));i=n}};`;
  const fault = (code,why) => { fs.writeFileSync(at('fault.js'),`const fs=require('fs');${code}`); refused(run('-r',at('fault.js'),movie,'prep24','pics24','x'),why); fs.unlinkSync(at('fault.js')); };
  fault(`const f=fs.readFileSync;fs.readFileSync=(p,...a)=>{if(/frame-000007/.test(p))throw Error('read failed');return f(p,...a)};`,/read failed/);
  fault(spawn(`if(enc)a[a.indexOf('libx264')]='no-such-codec'`),/ffmpeg.exe failed/);
  fault(spawn(`if(enc)return {status:null,signal:'SIGTERM',stderr:'',stdout:''}`),/ffmpeg.exe failed: SIGTERM/);
  fault(cut+spawn(`if(enc)o.input=Buffer.concat(cut(o.input).slice(1))`),/py failed: [^]*frame count|py failed: [^]*length differs/);
  fault(cut+spawn(`if(enc){const l=cut(o.input);l[8]=l[7];o.input=Buffer.concat(l)}`),/Movie frame 8 /);
  fault(cut+spawn(`if(enc){const l=cut(o.input);[l[2],l[12]]=[l[12],l[2]];o.input=Buffer.concat(l)}`),/Movie frame \d+ /);
  fault(spawn(`if(enc)a[a.indexOf('-framerate')+1]='30'`),/py failed: /);
  fault(spawn(`if(enc)a.splice(a.indexOf('-an'),1,'-f','lavfi','-i','anullsrc','-t','1')`),/py failed: [^]*sound/);
  fault(spawn(`if(enc)fs.appendFileSync(${JSON.stringify(at('pics24/'+LIST))},' ')`),/changed meanwhile/); fs.writeFileSync(at('pics24/'+LIST),listed);
  fault(`const w=fs.writeFileSync;fs.writeFileSync=(p,...a)=>{if(/Preview Receipt/.test(p))throw Error('disk full');return w(p,...a)};`,/disk full/);
  fault(`const m=fs.renameSync;fs.renameSync=(a,b)=>{if(/x$/.test(b))throw Error('rename failed');return m(a,b)};`,/rename failed/);
  assert.equal(all(),before,'the sources are only read'); assert.equal(fs.readdirSync(dir).length,here);
  // Someone else takes the name at the last moment: theirs stays, ours goes.
  fs.writeFileSync(at('taken.js'),`const fs=require('fs'),m=fs.renameSync;fs.renameSync=(a,b)=>{if(/y$/.test(b)&&!fs.existsSync(b)){fs.mkdirSync(b);fs.writeFileSync(b+'/theirs','1')}return m(a,b)};`);
  assert.equal(run('-r',at('taken.js'),movie,'prep24','pics24','y').status,1); assert.deepEqual(fs.readdirSync(at('y')),['theirs']); assert.ok(!fs.readdirSync(dir).some(n => n.startsWith('.animator')));
});
