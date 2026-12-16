'use strict';
// One short shot. The reference is a closed smile. Optional moving footage
// supplies camera motion and blinking, never replacement audio.
const fs = require('node:fs'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const {selected} = require('./shot-preview');
const {stageVideo} = require('./stage-video');
const {safeEnv} = require('./gpu-face');
const lab = 'C:\\Users\\jason\\api-programs\\gpu-animation-lab';
const python = path.join(lab,'python','cpython-3.10-windows-x86_64-none','python.exe');
const bin = 'C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin';
function expect(ok,message) { if (!ok) throw Error(message); }
function read(file) {
  expect(/\.json$/i.test(file) && fs.statSync(file).size<=200000,'Expected small JSON file');
  return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
}
const {phraseKeys,shapes} = require('./sing-phrases');
function prepare(file,compare) {
  const manifest = selected(path.resolve(file),false);
  const p = read(manifest);
  if(compare){
    if(typeof p.output!=='string'||!/\.mp4$/i.test(p.output))throw Error('Plan needs an output MP4');
    expect(path.resolve(compare).toLowerCase()!==path.resolve(path.dirname(manifest),p.output).toLowerCase(),'Use a separate comparison filename');
    p.output=path.resolve(compare);
  }
  const keys = ['image','audio','output','fps','frames','line','drop','cues','keys','video','at','lossless','strands','phrases','trackRegion'];
  expect(Object.keys(p).every(k=>keys.includes(k)),'Unknown plan field');
  for(const k of ['image','audio','output','video','cues']){
    if(['video','cues'].includes(k) && !(k in p))continue;
    expect(typeof p[k]==='string' && p[k] && !/onedrive/i.test(p[k]),'Invalid media path');
    p[k]=selected(path.resolve(path.dirname(manifest),p[k]),k==='output');
  }
  expect(/\.png$/i.test(p.image)&&/\.wav$/i.test(p.audio)&&(!p.video||/\.mp4$/i.test(p.video)),'Use PNG, WAV and optional MP4');
  expect(Number.isInteger(p.fps)&&p.fps>=12&&p.fps<=60&&Number.isInteger(p.frames)&&p.frames>=2&&p.frames<=10*p.fps,'Use 12–60 fps, up to 10 seconds');
  p.at ??= 0;
  expect(Number.isFinite(p.at)&&p.at>=0&&(p.video||p.at===0),'Invalid video start');
  expect(!('lossless' in p)||typeof p.lossless==='boolean','Invalid lossless flag');
  expect(Number.isFinite(p.drop)&&p.drop>=1&&p.drop<=150,'Invalid jaw depth');
  expect(Array.isArray(p.line)&&p.line.length>=3&&p.line.length<=100&&p.line.every((a,i)=>
    Array.isArray(a)&&a.length===2&&a.every(Number.isInteger)&&(!i||a[0]>p.line[i-1][0])),'Trace the closed smile from left to right');
  if ('strands' in p) expect(Array.isArray(p.strands)&&p.strands.length<=12&&p.strands.every(s=>
    Array.isArray(s)&&s.length===4&&s.every(Number.isFinite)&&s[3]>s[1]),'Use [topX,topY,bottomX,bottomY] strands');
  if('trackRegion' in p)expect(p.video&&Array.isArray(p.trackRegion)&&p.trackRegion.length===4&&
    p.trackRegion.every(q=>Number.isSafeInteger(q)&&q>=0&&q<=3840),'Expected trackRegion [left,top,width,height] and a matching video');
  expect(['keys','cues','phrases'].filter(k=>k in p).length===1,'Choose keys, phrases or Rhubarb cues');
  if ('phrases' in p) {
    p.keys=phraseKeys(p.phrases,p.frames,p.fps);
    delete p.phrases;
  }
  p.compare=Boolean(compare);
  if(p.cues) {
    const cues=read(p.cues).mouthCues;
    expect(Array.isArray(cues)&&cues.length>0&&cues.length<=500&&cues.every((c,i)=>
      Number.isFinite(c.start)&&Number.isFinite(c.end)&&c.start>=(i?cues[i-1].end:0)&&c.end>c.start&&c.end<=p.frames/p.fps+.02&&typeof c.value==='string'&&/^[A-HX]$/.test(c.value)),'Invalid Rhubarb cues');
    p.cues=cues;
  } else {
    expect(Array.isArray(p.keys)&&p.keys.length>=2&&p.keys[0][0]===0&&p.keys.at(-1)[0]===p.frames-1&&
      p.keys.every((a,i)=>Array.isArray(a)&&a.length===3&&Number.isInteger(a[0])&&(!i||a[0]>p.keys[i-1][0])&&
      a.slice(1).every(v=>Number.isFinite(v)&&v>=0&&v<=1)),'Expected ordered [frame, opening, roundness] keys through final frame');
  }
  return p;
}
function execute(p,part) {
  const result=spawnSync(python,['-I','-S','-B',path.join(__dirname,'sing_render.py')],{
    input:JSON.stringify({...p,output:part,bin}),encoding:'utf8',env:safeEnv(),windowsHide:true,timeout:180000
  });
  if(result.error||result.status!==0)throw Error(result.error?.message||result.stderr||'Singing preview failed');
  return JSON.parse(result.stdout);
}
async function main(args) {
  if(args.length===1&&['--help','-h'].includes(args[0])){
    console.log('node music-video.js sing PLAN.json [--compare NEW.mp4] [--run]\nCPU singing preview from a traced smile and timed keys, phrases or Rhubarb JSON. --compare creates a synchronized split-screen test instead of the clean clip. Preview only by default.\nUse --sounds for the sound table or PLAN.json --keys for expanded frame keys on stdout.');
    return;
  }
  if(args.length===1&&args[0]==='--sounds'){console.log(JSON.stringify(shapes,null,2));return;}
  const [file,...opts]=args;
  expect(file&&!file.startsWith('--'),'Expected PLAN.json');
  if(opts.length===1&&opts[0]==='--keys'){
    const p=read(selected(path.resolve(file),false));
    expect(Number.isInteger(p.fps)&&p.fps>=12&&p.fps<=60&&Number.isInteger(p.frames)&&p.frames>=2&&p.frames<=p.fps*10,'Invalid timing');
    console.log(JSON.stringify({keys:phraseKeys(p.phrases,p.frames,p.fps)}));return;
  }
  const run=opts.at(-1)==='--run';
  if(run)opts.pop();
  expect(!opts.length||(opts.length===2&&opts[0]==='--compare'&&opts[1]&&!opts[1].startsWith('--')),'Expected PLAN.json [--compare NEW.mp4] [--run]');
  const p=prepare(file,opts[1]);
  const report=run?await stageVideo(p.output,part=>execute(p,part)):execute(p,null);
  console.log(JSON.stringify({...report,output:p.output,apiCalls:0},null,2));
}
if(require.main===module) main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={prepare,main};
