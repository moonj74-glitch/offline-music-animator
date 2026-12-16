'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname,'..'), temp = fs.mkdtempSync(path.join(os.tmpdir(),'animator-pipeline-test-'));
const entry = path.join(root,'music-video.js'), ffmpeg = process.env.FFMPEG || 'ffmpeg', ffprobe = process.env.FFPROBE || 'ffprobe';
function run(bin,args) { return spawnSync(bin,args,{encoding:'utf8',windowsHide:true, cwd:temp}); }
function ok(bin,args) { const p=run(bin,args);assert.equal(p.status,0,`${p.stdout}\n${p.stderr}`);return p.stdout; }
function bmp(name,r,g,b) {
  const image=Buffer.alloc(54+64*64*3); image.write('BM'); image.writeUInt32LE(image.length,2); image.writeUInt32LE(54,10); image.writeUInt32LE(40,14);
  image.writeInt32LE(64,18); image.writeInt32LE(64,22); image.writeUInt16LE(1,26); image.writeUInt16LE(24,28);
  for(let p=54;p<image.length;p+=3){image[p]=b;image[p+1]=g;image[p+2]=r;} fs.writeFileSync(path.join(temp,name),image);
}
test.before(()=>{
  bmp('face.bmp',0,0,190);bmp('mouth.bmp',210,0,0);bmp('still.bmp',0,190,0);
  ok(ffmpeg,['-v','error','-f','lavfi','-i','sine=frequency=440:duration=2','-n',path.join(temp,'song.wav')]);
  fs.writeFileSync(path.join(temp,'lyrics.srt'),'1\n00:00:00,200 --> 00:00:01,500\nMade up test caption\n');
});
test.after(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200}));
test('offline mouth clip, video edit and timed lyrics work together',()=>{
  const inputs=['face.bmp','mouth.bmp','still.bmp','song.wav','lyrics.srt'];
  const original=inputs.map(name=>fs.readFileSync(path.join(temp,name)));
  const mouth={background:'face.bmp',output:'mouth.mp4',width:64,height:64,fps:10,duration:1,mouth:{x:16,y:32,width:32,height:16},cues:[{start:0,end:1,image:'mouth.bmp'}]};
  fs.writeFileSync(path.join(temp,'mouth.json'),JSON.stringify(mouth));
  ok(process.execPath,[entry,'mouth',path.join(temp,'mouth.json'),'--ffmpeg',ffmpeg]);
  const move={from:1,to:1}, pan={from:{x:.5,y:.5},to:{x:.5,y:.5}};
  const manifest={width:64,height:64,fps:10,audio:'song.wav',output:'draft.mp4',segments:[{video:'mouth.mp4',end:'freeze',duration:1,zoom:move,pan},{image:'still.bmp',duration:1,zoom:move,pan}]};
  fs.writeFileSync(path.join(temp,'edit.json'),JSON.stringify(manifest));
  ok(process.execPath,[entry,'render',path.join(temp,'edit.json'),'--ffmpeg',ffmpeg]);
  ok(process.execPath,[entry,'captions',path.join(temp,'draft.mp4'),path.join(temp,'lyrics.srt'),path.join(temp,'captioned.mp4'),'--ffmpeg',ffmpeg]);
  const info=JSON.parse(ok(ffprobe,['-v','error','-count_frames','-show_entries','stream=codec_type,nb_read_frames,duration','-of','json',path.join(temp,'captioned.mp4')]));
  assert.equal(info.streams.find(s=>s.codec_type==='video').nb_read_frames,'20');
  assert.ok(info.streams.some(s=>s.codec_type==='audio'));
  inputs.forEach((name,i)=>assert.deepEqual(fs.readFileSync(path.join(temp,name)),original[i]));
});
