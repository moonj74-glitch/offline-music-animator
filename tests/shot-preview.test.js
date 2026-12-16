'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {parse,selected} = require('../shot-preview.js');
const ffmpeg = 'C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin\\ffmpeg.exe';
const cli = path.join(__dirname, '..', 'shot-preview.js');
function processRun(args) { return spawnSync(process.execPath,[cli,...args],{encoding:'utf8',windowsHide:true,timeout:60000}); }
test('requires bounded time ranges and explicit run',()=>{
  const args=['--video','v','--motion','m','--at','1','--duration','2','--output','o'];
  assert.equal(parse(args).run,false); assert.equal(parse([...args,'--run']).run,true);
  assert.throws(()=>parse([...args,'--run','--run']));
  assert.throws(()=>parse(['--video','v','--motion','m','--at','1','--duration','11','--output','o']));
  assert.throws(()=>parse(['--video','v','--motion','m','--at','NaN','--duration','1','--output','o']));
  assert.throws(()=>selected('C:\\Users\\jason\\OneDrive\\x.mp4',false));
  assert.throws(()=>selected('\\\\server\\share\\x.mp4',false));
});
test('makes a short local preview with sound and preserves inputs',t=>{
  const root='C:\\Users\\jason', dir=fs.mkdtempSync(path.join(root,'.shot-preview-test-'));
  t.after(()=>{ assert.equal(path.dirname(dir),root); assert.match(path.basename(dir),/^\.shot-preview-test-/); fs.rmSync(dir,{recursive:true,force:true}); });
  const base=path.join(dir,'base.mp4'), motion=path.join(dir,'motion.mp4'), output=path.join(dir,'test.mp4');
  const make=(args)=>{const r=spawnSync(ffmpeg,['-hide_banner','-loglevel','error','-n',...args],{encoding:'utf8',windowsHide:true,timeout:30000});assert.equal(r.status,0,r.stderr);};
  make(['-f','lavfi','-i','color=c=red:s=160x90:r=10:d=4','-f','lavfi','-i','sine=frequency=440:duration=4','-c:v','mpeg4','-c:a','aac','-shortest',base]);
  make(['-f','lavfi','-i','color=c=blue:s=160x90:r=10:d=2','-c:v','mpeg4',motion]);
  const original=fs.readFileSync(base), args=['--video',base,'--motion',motion,'--at','1','--duration','1','--before','0.5','--after','0.5','--output',output];
  let r=processRun(args); assert.equal(r.status,0,r.stderr); assert.equal(fs.existsSync(output),false);
  r=processRun([...args,'--run']); assert.equal(r.status,0,r.stderr); assert.equal(JSON.parse(r.stdout).apiCalls,0);
  assert.deepEqual(fs.readFileSync(base),original); const produced=fs.readFileSync(output);
  r=processRun([...args,'--run']); assert.notEqual(r.status,0); assert.deepEqual(fs.readFileSync(output),produced);
  const colors=path.join(dir,'colors.mp4'),cut=path.join(dir,'cut.mp4');
  make(['-f','lavfi','-i','color=yellow:s=160x90:r=10:d=1','-f','lavfi','-i','color=blue:s=160x90:r=10:d=1','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0','-c:v','libx264',colors]);
  const change=args.map(s=>s===motion?colors:s===output?cut:s);
  for(const opts of [['--fade','0.6'],['--motion-start','1.2']]){
    assert.notEqual(processRun([...change,...opts,'--run']).status,0);
    assert.ok(!fs.existsSync(cut));
  }
  r=processRun([...change,'--motion-start','1','--fade','0','--run']);
  assert.equal(r.status,0,r.stderr);
  const pixels=spawnSync(ffmpeg,['-v','error','-i',cut,'-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{windowsHide:true});
  assert.equal(pixels.status,0);
  assert.equal(pixels.stdout.length,60);
  for(let i=0;i<20;i++)assert.ok(pixels.stdout[i*3+(i>=5&&i<15?2:0)]>180,'wrong color frame '+i);
  const shortAudio=path.join(dir,'short-audio.mp4'), rejected=path.join(dir,'short-output.mp4');
  make(['-f','lavfi','-i','color=c=red:s=160x90:r=10:d=4','-f','lavfi','-i','sine=frequency=440:duration=1','-c:v','mpeg4','-c:a','aac',shortAudio]);
  r=processRun(['--video',shortAudio,'--motion',motion,'--at','1.5','--duration','1','--before','0','--after','0','--output',rejected,'--run']);
  assert.notEqual(r.status,0);assert.match(r.stderr,/does not cover/);assert.equal(fs.existsSync(rejected),false);
});
