'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname,'..'), temp = fs.mkdtempSync(path.join(os.tmpdir(),'animator-mouth-test-'));
const app = path.join(root,'mouth-animator.js'), ffmpeg = process.env.FFMPEG || 'ffmpeg';
function run(bin,args) { return spawnSync(bin,args,{encoding:'utf8',windowsHide:true}); }
function bmp(name,r,g,b) {
  const image=Buffer.alloc(54+64*64*3); image.write('BM'); image.writeUInt32LE(image.length,2); image.writeUInt32LE(54,10); image.writeUInt32LE(40,14);
  image.writeInt32LE(64,18); image.writeInt32LE(64,22); image.writeUInt16LE(1,26); image.writeUInt16LE(24,28);
  for(let p=54;p<image.length;p+=3){image[p]=b;image[p+1]=g;image[p+2]=r;} fs.writeFileSync(path.join(temp,name),image);
}
const planFile=path.join(temp,'plan.json'), out=path.join(temp,'mouth.mp4');
function plan(){return {background:'face.bmp',output:'mouth.mp4',width:64,height:64,fps:10,duration:2,mouth:{x:16,y:32,width:32,height:16},cues:[{start:0,end:1,image:'open.bmp'},{start:1,end:2,image:'closed.bmp'}]};}
test.before(()=>{bmp('face.bmp',0,0,190);bmp('open.bmp',210,0,0);bmp('closed.bmp',0,210,0);fs.writeFileSync(planFile,JSON.stringify(plan()));});
test.after(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200}));
test('dry run validates a plan without producing a clip or calling an API',()=>{
  const p=run(process.execPath,[app,planFile,'--dry-run']); assert.equal(p.status,0,p.stderr);
  const report=JSON.parse(p.stdout); assert.equal(report.cues,2); assert.equal(report.apiCalls,0); assert.equal(fs.existsSync(out),false);
});
test('renders changing mouth shapes at the specified times without altering inputs',()=>{
  const before=fs.readFileSync(path.join(temp,'face.bmp'));
  const p=run(process.execPath,[app,planFile,'--ffmpeg',ffmpeg]);assert.equal(p.status,0,p.stderr);assert.ok(fs.statSync(out).size>0);
  assert.deepEqual(fs.readFileSync(path.join(temp,'face.bmp')),before);
  function frame(time){const r=spawnSync(ffmpeg,['-v','error','-ss',String(time),'-i',out,'-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true,maxBuffer:1024*1024});assert.equal(r.status,0,r.stderr.toString());return r.stdout;}
  const first=frame(0.3),second=frame(1.3),p0=(40*64+30)*3;
  assert.ok(first[p0]>first[p0+1]+50,'first mouth is red');assert.ok(second[p0+1]>second[p0]+50,'second mouth is green');
  const saved=fs.readFileSync(out),again=run(process.execPath,[app,planFile,'--ffmpeg',ffmpeg]);assert.notEqual(again.status,0);assert.deepEqual(fs.readFileSync(out),saved);
});
test('a long line can use a few mouth pictures many times',()=>{
  const m=plan();m.output='many.mp4';m.duration=6;m.cues=Array.from({length:60},(_,i)=>({start:i/10,end:(i+1)/10,image:i%2?'closed.bmp':'open.bmp'}));const f=path.join(temp,'many.json');fs.writeFileSync(f,JSON.stringify(m));
  const p=run(process.execPath,[app,f,'--ffmpeg',ffmpeg]);assert.equal(p.status,0,p.stderr);
  const r=spawnSync(ffmpeg,['-v','error','-i',path.join(temp,'many.mp4'),'-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true,maxBuffer:4e6}),size=64*64*3,p0=(40*64+30)*3;assert.equal(r.stdout.length,60*size);
  for(let i=0;i<60;i++){const red=r.stdout[i*size+p0],green=r.stdout[i*size+p0+1];assert.ok(i%2?green>red+50:red>green+50,`frame ${i}: ${red},${green}`);}
});
test('rejects overlapping cues and does not create a file',()=>{
  const m=plan();m.output='bad.mp4';m.cues[1].start=0.5;const f=path.join(temp,'bad.json');fs.writeFileSync(f,JSON.stringify(m));
  const p=run(process.execPath,[app,f,'--dry-run']);assert.notEqual(p.status,0);assert.match(p.stderr,/overlap/);assert.equal(fs.existsSync(path.join(temp,'bad.mp4')),false);
});
