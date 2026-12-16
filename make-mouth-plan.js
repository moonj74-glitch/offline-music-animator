#!/usr/bin/env node
'use strict';

// Audio-level mouth guidance only. This is not phoneme recognition or real lip sync.
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const mouth = require('./mouth-animator');

function main(args) {
  if (args.length === 1 && ['--help','-h'].includes(args[0])) {
    console.log('Usage: node make-mouth-plan.js --audio VOCAL --background FACE --open OPEN.png --closed CLOSED.png --manifest PLAN.json --output CLIP.mp4 --duration SECONDS --x X --y Y --mouth-width W --mouth-height H [--offset SECONDS] [--threshold 0.05] [--open-threshold T] [--close-threshold T] [--min-cue SECONDS] [--width 1920 --height 1080 --fps 30] [--dry-run]');
    console.log('Hysteresis: the mouth opens at --open-threshold and closes only below --close-threshold (both default to --threshold, so a single threshold behaves as before). --min-cue merges mouth states shorter than SECONDS into the surrounding state to suppress flicker.');
    return 0;
  }
  const keys = new Set(['audio','background','open','closed','manifest','output','duration','x','y','mouth-width','mouth-height','offset','threshold','open-threshold','close-threshold','min-cue','width','height','fps','ffmpeg']);
  const options = {width:'1920',height:'1080',fps:'30',offset:'0',threshold:'0.05',ffmpeg:'ffmpeg'}, seen = new Set();
  let dry = false;
  for (let i=0;i<args.length;i++) {
    if (args[i] === '--dry-run' && !dry) {dry=true;continue;}
    const key = args[i].startsWith('--') ? args[i].slice(2) : '';
    if (!keys.has(key) || seen.has(key) || i+1>=args.length || args[i+1].startsWith('--')) throw Error(`Unknown, repeated or incomplete option: ${args[i]}`);
    seen.add(key); options[key]=args[++i];
  }
  for (const key of ['audio','background','open','closed','manifest','output','duration','x','y','mouth-width','mouth-height']) if (!Object.hasOwn(options,key)) throw Error(`Missing --${key}`);
  const val = (key,min,max,integer=false) => {const n=Number(options[key]);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(`Invalid --${key}`);return n;};
  const duration=val('duration',0.2,15), offset=val('offset',0,7200), threshold=val('threshold',0,1), fps=val('fps',1,60,true);
  const openThreshold=Object.hasOwn(options,'open-threshold')?val('open-threshold',0,1):threshold;
  const closeThreshold=Object.hasOwn(options,'close-threshold')?val('close-threshold',0,openThreshold):threshold;
  const minCue=Object.hasOwn(options,'min-cue')?val('min-cue',0,duration):0;
  const manifest=path.resolve(options.manifest), dir=fs.realpathSync(path.dirname(manifest));
  if (/onedrive/i.test(manifest)||/onedrive/i.test(dir)||/^(?:\\\\|\/\/)/.test(manifest)||/^(?:\\\\|\/\/)/.test(dir)||path.extname(manifest).toLowerCase()!=='.json') throw Error('Manifest must be a local JSON path outside OneDrive');
  if (fs.existsSync(manifest)) throw Error('Manifest already exists; choose a new filename');
  if (/onedrive/i.test(options.audio) || /onedrive/i.test(path.resolve(options.audio)) || /^(?:\\\\|\/\/)/.test(options.audio) || (/^[a-z][a-z0-9+.-]*:/i.test(options.audio) && !/^[a-z]:[\\/]/i.test(options.audio))) throw Error('Audio must be a local path outside OneDrive');
  const audio=fs.realpathSync(path.resolve(options.audio));
  if (/onedrive/i.test(audio)||/^(?:\\\\|\/\/)/.test(audio)||!new Set(['.wav','.mp3','.m4a','.aac','.flac','.ogg','.opus']).has(path.extname(audio).toLowerCase())||!fs.statSync(audio).isFile()) throw Error('Audio must be a supported local file outside OneDrive');
  const plan={background:path.resolve(options.background),output:path.resolve(options.output),width:val('width',16,3840,true),height:val('height',16,2160,true),fps,duration,
    mouth:{x:val('x',0,3839,true),y:val('y',0,2159,true),width:val('mouth-width',1,3840,true),height:val('mouth-height',1,2160,true)},
    cues:[{start:0,end:duration,image:path.resolve(options.open)}]};
  mouth.validate(plan,manifest);
  // Validate the second image before invoking FFmpeg.
  mouth.validate({...plan,cues:[{start:0,end:duration,image:path.resolve(options.closed)}]},manifest);
  const samples=spawnSync(options.ffmpeg,['-v','error','-nostdin','-protocol_whitelist','file,pipe','-ss',String(offset),'-i',audio,'-t',String(duration),'-vn','-ac','1','-ar','8000','-f','s16le','pipe:1'],{windowsHide:true,maxBuffer:1024*1024});
  if(samples.error||samples.status!==0)throw Error(`Could not read audio: ${samples.error?.message||samples.stderr.toString().trim()}`);
  const window=2400, total=Math.ceil(duration*8000), raw=[];
  if(samples.stdout.length/2 + 100 < total)throw Error('Audio is shorter than the requested clip at this offset');
  const openImg=path.resolve(options.open), closedImg=path.resolve(options.closed);
  let state=null;
  for(let start=0;start<total;start+=window){
    const end=Math.min(start+window,total);let sum=0;
    for(let i=start;i<end;i++){const sample=i*2+1<samples.stdout.length?samples.stdout.readInt16LE(i*2)/32768:0;sum+=sample*sample;}
    const rms=Math.sqrt(sum/(end-start));
    if(state===null)state=rms>=openThreshold?openImg:closedImg;
    else if(rms>=openThreshold)state=openImg;
    else if(rms<closeThreshold)state=closedImg;
    const from=start/8000,to=Math.min(end/8000,duration),prev=raw[raw.length-1];
    if(prev&&prev.image===state)prev.end=to;else raw.push({start:from,end:to,image:state});
  }
  // Merge mouth states shorter than minCue into the surrounding state to suppress flicker.
  let cues=raw;
  if(minCue>0&&raw.length>1){
    cues=raw.map(c=>({...c}));
    for(let i=0;i<cues.length;i++){
      if(cues[i].end-cues[i].start>=minCue)continue;
      const image=(i>0?cues[i-1]:cues[i+1]).image;
      cues[i].image=image;
    }
    const merged=[];
    for(const c of cues){const prev=merged[merged.length-1];if(prev&&prev.image===c.image)prev.end=c.end;else merged.push({...c});}
    cues=merged;
  }
  plan.cues=cues;
  mouth.validate(plan,manifest);
  if(!dry)fs.writeFileSync(manifest,JSON.stringify(plan,null,2)+'\n',{encoding:'utf8',flag:'wx'});
  const note='Volume-based mouth opening only; not word-accurate. Isolated vocal recommended; review timings.'+(minCue>0?` Flickers under ${minCue}s were merged (${raw.length} raw windows -> ${cues.length} cues).`:'');
  console.log(JSON.stringify({mode:dry?'dry-run':'created',manifest,cues:cues.length,seconds:duration,apiCalls:0,note},null,2));
  return 0;
}
if(require.main===module){try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(`Error: ${e.message}`);process.exitCode=1;}}
module.exports={main};
