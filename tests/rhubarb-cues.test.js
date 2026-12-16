'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const app=require('../rhubarb-cues.js'),cli=path.join(__dirname,'..','rhubarb-cues.js');
const ffmpeg='C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin\\ffmpeg.exe';
test('cues are explicit, bounded and reject prohibited paths',()=>{
  assert.equal(app.parse(['--audio','a','--output','b']).run,false);
  assert.equal(app.parse(['--audio','a','--output','b','--run']).run,true);
  assert.throws(()=>app.parse(['--audio','a','--output','b','--run','--run']));
  assert.throws(()=>app.parse(['--audio','a','--output','b','--recognizer','unknown']));
  assert.throws(()=>app.local('C:\\Users\\jason\\OneDrive\\a.wav',['.wav']));
});
test('runs locally without artwork, never overwrites output or source',t=>{
  const root='C:\\Users\\jason',dir=fs.mkdtempSync(path.join(root,'.rhubarb-cue-test-'));
  t.after(()=>{assert.equal(path.dirname(dir),root);assert.match(path.basename(dir),/^\.rhubarb-cue-test-/);fs.rmSync(dir,{recursive:true,force:true});});
  const audio=path.join(dir,'silence.wav'),out=path.join(dir,'cues.json');
  const make=spawnSync(ffmpeg,['-hide_banner','-loglevel','error','-n','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','1','-c:a','pcm_s16le',audio],{encoding:'utf8',windowsHide:true,timeout:15000});
  assert.equal(make.status,0,make.stderr);const original=fs.readFileSync(audio);
  const args=['--audio',audio,'--output',out];
  const run=(more=[])=>spawnSync(process.execPath,[cli,...args,...more],{encoding:'utf8',windowsHide:true,timeout:30000});
  let r=run();assert.equal(r.status,0,r.stderr);assert.equal(fs.existsSync(out),false);
  r=run(['--run']);assert.equal(r.status,0,r.stderr);assert.equal(JSON.parse(r.stdout).apiCalls,0);
  assert.ok(JSON.parse(fs.readFileSync(out)).mouthCues.length);assert.deepEqual(fs.readFileSync(audio),original);
  const first=fs.readFileSync(out);r=run(['--run']);assert.notEqual(r.status,0);assert.deepEqual(fs.readFileSync(out),first);
});
