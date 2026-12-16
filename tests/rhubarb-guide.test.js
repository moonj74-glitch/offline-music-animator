'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'rhubarb-animator-test-'));
const {convert}=require('../rhubarb-guide');
function bmp(name){const b=Buffer.alloc(54+64*64*3);b.write('BM');b.writeUInt32LE(b.length,2);b.writeUInt32LE(54,10);b.writeUInt32LE(40,14);b.writeInt32LE(64,18);b.writeInt32LE(64,22);b.writeUInt16LE(1,26);b.writeUInt16LE(24,28);b.fill(100,54);fs.writeFileSync(path.join(temp,name),b);}
function wav(){const n=8000,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);fs.writeFileSync(path.join(temp,'silence.wav'),b);}
const settings=()=>({manifest:path.join(temp,'plan.json'),background:path.join(temp,'face.bmp'),output:path.join(temp,'mouth.mp4'),width:64,height:64,fps:10,mouth:{x:16,y:32,width:32,height:16}});
test.before(()=>{bmp('face.bmp');bmp('closed.bmp');wav();});
test.after(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200}));
test('maps explicit Rhubarb cues to approved mouth art and rejects missing shapes',()=>{
  const result={metadata:{duration:1},mouthCues:[{start:0,end:0.4,value:'X'},{start:0.4,end:1,value:'A'}]};
  const mapping={X:'closed.bmp',A:'closed.bmp'},plan=convert(result,mapping,temp,settings());
  assert.equal(plan.cues.length,2);assert.equal(plan.duration,1);assert.equal(plan.cues[0].image,path.join(temp,'closed.bmp'));
  assert.throws(()=>convert(result,{X:'closed.bmp'},temp,settings()),/shape A/);
  result.mouthCues[1].start=0.2;assert.throws(()=>convert(result,mapping,temp,settings()),/Invalid Rhubarb cue/);
});
test('bundled Rhubarb generates an offline plan for synthetic silence',()=>{
  const mapping=path.join(temp,'shapes.json');fs.writeFileSync(mapping,JSON.stringify({X:'closed.bmp',A:'closed.bmp',B:'closed.bmp',C:'closed.bmp',D:'closed.bmp',E:'closed.bmp',F:'closed.bmp'}));
  const app=path.join(root,'music-video.js'),argv=[app,'rhubarb-guide','--audio',path.join(temp,'silence.wav'),'--background',path.join(temp,'face.bmp'),'--shapes',mapping,'--manifest',path.join(temp,'plan.json'),'--output',path.join(temp,'mouth.mp4'),'--x','16','--y','32','--mouth-width','32','--mouth-height','16','--width','64','--height','64','--fps','10','--recognizer','phonetic'];
  const before=fs.readFileSync(path.join(temp,'silence.wav'));
  const dry=spawnSync(process.execPath,[...argv,'--dry-run'],{encoding:'utf8',windowsHide:true,timeout:120000});assert.equal(dry.status,0,dry.stderr);assert.equal(JSON.parse(dry.stdout).apiCalls,0);assert.equal(fs.existsSync(path.join(temp,'plan.json')),false);
  const real=spawnSync(process.execPath,argv,{encoding:'utf8',windowsHide:true,timeout:120000});assert.equal(real.status,0,real.stderr);assert.ok(JSON.parse(fs.readFileSync(path.join(temp,'plan.json'),'utf8')).cues.length>0);
  const saved=fs.readFileSync(path.join(temp,'plan.json'));const repeat=spawnSync(process.execPath,argv,{encoding:'utf8',windowsHide:true,timeout:120000});assert.notEqual(repeat.status,0);assert.deepEqual(fs.readFileSync(path.join(temp,'plan.json')),saved);assert.deepEqual(fs.readFileSync(path.join(temp,'silence.wav')),before);
});
