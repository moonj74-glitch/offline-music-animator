'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const root=path.resolve(__dirname,'..'), temp=fs.mkdtempSync(path.join(os.tmpdir(),'animator-mouth-guide-test-'));
const app=path.join(root,'music-video.js'),ffmpeg=process.env.FFMPEG || 'ffmpeg';
function bmp(name,r,g,b){const a=Buffer.alloc(54+64*64*3);a.write('BM');a.writeUInt32LE(a.length,2);a.writeUInt32LE(54,10);a.writeUInt32LE(40,14);a.writeInt32LE(64,18);a.writeInt32LE(64,22);a.writeUInt16LE(1,26);a.writeUInt16LE(24,28);for(let i=54;i<a.length;i+=3){a[i]=b;a[i+1]=g;a[i+2]=r;}fs.writeFileSync(path.join(temp,name),a);}
function wav(){const n=9600,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=4800;i<n;i++)b.writeInt16LE(Math.round(12000*Math.sin(2*Math.PI*440*i/8000)),44+i*2);fs.writeFileSync(path.join(temp,'vocal.wav'),b);}
function run(args){return spawnSync(process.execPath,[app,...args],{encoding:'utf8',windowsHide:true,cwd:temp});}
function args(){return ['mouth-guide','--audio','vocal.wav','--background','face.bmp','--open','open.bmp','--closed','closed.bmp','--manifest','guide.json','--output','guide.mp4','--duration','1.2','--width','64','--height','64','--fps','10','--x','16','--y','32','--mouth-width','32','--mouth-height','16','--ffmpeg',ffmpeg];}
test.before(()=>{bmp('face.bmp',0,0,190);bmp('open.bmp',210,0,0);bmp('closed.bmp',0,210,0);wav();});
test.after(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200}));
test('automatically suggests open and closed mouth by audio volume, with no API',()=>{
  const before=fs.readFileSync(path.join(temp,'vocal.wav'));
  const preview=run([...args(),'--dry-run']);assert.equal(preview.status,0,preview.stderr);assert.equal(JSON.parse(preview.stdout).apiCalls,0);assert.equal(fs.existsSync(path.join(temp,'guide.json')),false);
  const made=run(args());assert.equal(made.status,0,made.stderr);
  const plan=JSON.parse(fs.readFileSync(path.join(temp,'guide.json'),'utf8'));
  assert.equal(plan.cues.length,2);assert.equal(path.basename(plan.cues[0].image),'closed.bmp');assert.equal(path.basename(plan.cues[1].image),'open.bmp');
  assert.equal(plan.cues[0].end,0.6);assert.equal(plan.cues[1].end,1.2);
  const render=run(['mouth',path.join(temp,'guide.json'),'--ffmpeg',ffmpeg]);assert.equal(render.status,0,render.stderr);assert.ok(fs.statSync(path.join(temp,'guide.mp4')).size>0);
  assert.deepEqual(fs.readFileSync(path.join(temp,'vocal.wav')),before);
  assert.notEqual(run(args()).status,0);
});
test('hysteresis and --min-cue suppress borderline flicker',()=>{
  // 1.2 s at 8 kHz: soft/loud/soft/loud in 0.3 s windows (window = 2400 samples).
  const n=9600,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++){const amp=(Math.floor(i/2400)%2===0)?0.05:0.1;b.writeInt16LE(Math.round(amp*32767*Math.sin(2*Math.PI*440*i/8000)),44+i*2);}
  fs.writeFileSync(path.join(temp,'flicker.wav'),b);
  const base=['mouth-guide','--audio','flicker.wav','--background','face.bmp','--open','open.bmp','--closed','closed.bmp','--duration','1.2','--width','64','--height','64','--fps','10','--x','16','--y','32','--mouth-width','32','--mouth-height','16','--ffmpeg',ffmpeg];
  const plain=run([...base,'--manifest','flicker-plain.json','--output','flicker-plain.mp4','--dry-run']);
  assert.equal(plain.status,0,plain.stderr);
  assert.equal(JSON.parse(plain.stdout).cues,4);
  const merged=run([...base,'--manifest','flicker-merged.json','--output','flicker-merged.mp4','--min-cue','0.5','--dry-run']);
  assert.equal(merged.status,0,merged.stderr);
  assert.equal(JSON.parse(merged.stdout).cues,1);
  const hyst=run([...base,'--manifest','flicker-hyst.json','--output','flicker-hyst.mp4','--open-threshold','0.08','--close-threshold','0.03','--dry-run']);
  assert.equal(hyst.status,0,hyst.stderr);
  const hystCues=JSON.parse(hyst.stdout).cues;
  assert.equal(hystCues,1);
});
test('refuses a guide longer than the supplied audio',()=>{
  const a=args();a[a.indexOf('--duration')+1]='2';a[a.indexOf('--manifest')+1]='too-long.json';a[a.indexOf('--output')+1]='too-long.mp4';
  const p=run(a);assert.notEqual(p.status,0);assert.match(p.stderr,/shorter than/);assert.equal(fs.existsSync(path.join(temp,'too-long.json')),false);
});
test('rejects OneDrive paths before reading audio',()=>{
  const a=args();a[a.indexOf('--audio')+1]='C:\\Users\\jason\\OneDrive - Personal\\vocal.wav';a[a.indexOf('--manifest')+1]='onedrive-test.json';a[a.indexOf('--output')+1]='onedrive-test.mp4';
  const p=run(a);assert.notEqual(p.status,0);assert.match(p.stderr,/OneDrive/);assert.equal(fs.existsSync(path.join(temp,'onedrive-test.json')),false);
});
