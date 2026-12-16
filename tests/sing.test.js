'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {spawnSync}=require('node:child_process');
const {prepare}=require('../sing');
const bin='C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin\\ffmpeg.exe';
test('CPU smile rig, tracked synthetic plate, Rhubarb and exact PCM',t=>{
  const cwd=fs.mkdtempSync('C:\\Users\\jason\\.sing-test-');
  t.after(()=>{assert.equal(path.dirname(cwd),'C:\\Users\\jason');fs.rmSync(cwd,{recursive:true,force:true,maxRetries:5});});
  function run(exe,args,ok=true){
    const r=spawnSync(exe,args,{cwd,windowsHide:true,timeout:30000,maxBuffer:8*1024*1024});
    if(ok)assert.equal(r.status,0,String(r.stderr));else assert.notEqual(r.status,0);
    return r.stdout;
  }
  const ff=(...args)=>run(bin,['-v','error','-n',...args]);
  const sing=(runFlag,ok)=>run(process.execPath,[path.join(__dirname,'..','music-video.js'),'sing','p.json',...(runFlag?['--run']:[])],ok);
  const write=(name,data)=>fs.writeFileSync(path.join(cwd,name),JSON.stringify(data));
  ff('-f','lavfi','-i','testsrc2=s=480x270,noise=alls=20:allf=u,drawbox=x=130:y=105:w=200:h=4:color=black:t=fill','-frames:v','1','face.png');
  ff('-f','lavfi','-i','sine=d=1:r=44100','voice.wav');
  ff('-loop','1','-i','face.png','-vf','crop=470:270:0:0,pad=480:270:4:0','-t','1','-c:v','libx264','plate.mp4');
  const p={image:'face.png',audio:'voice.wav',output:'test.mp4',fps:24,frames:24,
    line:[[130,107],[230,107],[330,107]],drop:22,strands:[[180,98,206,125]],lossless:true,keys:[[0,0,0],[10,1,.2],[23,0,0]]};
  write('p.json',p);
  sing(false);
  assert.ok(!fs.existsSync(path.join(cwd,p.output)));
  sing(true);
  sing(true,false);
  const pcm=name=>ff('-i',name,'-map','0:a','-f','s16le','pipe:1');
  assert.deepEqual(pcm(p.audio),pcm(p.output));
  const raw=ff('-i',p.output,'-vf','crop=120:80:160:80','-pix_fmt','gray','-f','rawvideo','pipe:1');
  const area=i=>raw.subarray(i*9600,(i+1)*9600);
  const diff=i=>area(i).reduce((sum,v,k)=>sum+Math.abs(v-area(0)[k]),0);
  assert.ok(diff(10)>diff(23)+30000);
  const phrase={...p,lossless:false,phrases:[[0,'AH'],[12,'M'],[16,'OH']],output:'new.mp4'};
  delete phrase.keys;
  write('p.json',phrase);
  const review=[path.join(__dirname,'..','music-video.js'),'sing','p.json','--compare','review.mp4'];
  assert.equal(JSON.parse(run(process.execPath,review)).mode,'dry-run');
  const audit=JSON.parse(run(process.execPath,[...review,'--run']));
  assert.equal(audit.ptsChecked,24);
  assert.equal(audit.width,1920);
  assert.ok(audit.zeroLagCorrelation>.95);
  assert.ok(!fs.existsSync(path.join(cwd,phrase.output)));
  run(process.execPath,[...review,'--run'],false);
  delete p.keys;
  Object.assign(p,{video:'plate.mp4',cues:'c.json',output:'tracked.mp4'});
  write('c.json',{mouthCues:[{start:0,end:.5,value:'D'},{start:.5,end:1,value:'A'}]});
  write('p.json',p);
  assert.ok(JSON.parse(sing(true)).minInliers>=12);
  p.output='reject.mp4';
  write('p.json',{...p,frames:25});
  sing(true,false);
  assert.ok(!fs.existsSync(path.join(cwd,p.output)));
  for(const bad of [{line:[[8,1],[3,3],[6,4]]},{drop:-2},{fps:500},{keys:[]},{image:'OneDrive/x.png'}]){
    write('p.json',{...p,...bad});
    assert.throws(()=>prepare(path.join(cwd,'p.json')));
  }
  write('p.json',p);
  write('c.json',{mouthCues:[{start:0,end:1,value:'Z'}]});
  assert.throws(()=>prepare(path.join(cwd,'p.json')));
});
