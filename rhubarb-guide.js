#!/usr/bin/env node
'use strict';
// Optional local Rhubarb integration: voice-to-mouth-shape cue plan, no API.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const mouth = require('./mouth-animator');

function local(input, label, extensions, exists = true) {
  if (typeof input !== 'string' || !input.trim() || input.includes('\0') || /onedrive/i.test(input) || /^(?:\\\\|\/\/)/.test(input) || (/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[a-z]:[\\/]/i.test(input))) throw Error(`${label} must be a local path outside OneDrive`);
  const resolved=path.resolve(input);
  if (/onedrive/i.test(resolved)||!extensions.has(path.extname(resolved).toLowerCase())) throw Error(`${label} has a prohibited location or unsupported extension`);
  const actual=exists?fs.realpathSync(resolved):path.join(fs.realpathSync(path.dirname(resolved)),path.basename(resolved));
  if (/onedrive/i.test(actual)||/^(?:\\\\|\/\/)/.test(actual)) throw Error(`${label} resolves to a prohibited location`);
  if(exists&&!fs.statSync(actual).isFile())throw Error(`${label} must be a file`);
  if(!exists&&fs.existsSync(actual))throw Error(`${label} already exists`);
  return actual;
}
function convert(raw, mapping, base, settings) {
  if(!raw||!raw.metadata||!Array.isArray(raw.mouthCues)||!raw.mouthCues.length)throw Error('Rhubarb returned no usable cues');
  if(!mapping||typeof mapping!=='object'||Array.isArray(mapping))throw Error('Shapes mapping must be an object');
  for(const key of Object.keys(mapping)) if(!/^[ABCDEFX]$/.test(key))throw Error(`Unknown shape ${key}; allowed shapes are A–F and X`);
  const duration=Number(raw.metadata.duration);
  if(!Number.isFinite(duration)||duration<=0||duration>15)throw Error('The audio must be no more than 15 seconds');
  let last=0;
  const cues=raw.mouthCues.map((cue,i)=>{
    if(!cue||typeof cue.start!=='number'||typeof cue.end!=='number'||!Number.isFinite(cue.start)||!Number.isFinite(cue.end)||cue.start<last-1e-7||cue.start>=cue.end||cue.end>duration+0.011||!(/^[ABCDEFX]$/).test(cue.value)) throw Error(`Invalid Rhubarb cue ${i+1}`);
    if(typeof mapping[cue.value]!=='string')throw Error(`Supply an approved image for Rhubarb shape ${cue.value}`);
    if(/onedrive/i.test(mapping[cue.value])||/^(?:\\\\|\/\/)/.test(mapping[cue.value])||(/^[a-z][a-z0-9+.-]*:/i.test(mapping[cue.value])&&!/^[a-z]:[\\/]/i.test(mapping[cue.value])))throw Error('Shape must be a local image outside OneDrive');
    last=cue.end;
    return {start:cue.start,end:cue.end,image:local(path.resolve(base,mapping[cue.value]),`shape ${cue.value}`,new Set(['.png','.jpg','.jpeg','.webp','.bmp']))};
  });
  // Round upward by a frame so the whole recognized excerpt fits.
  const clipDuration=Math.ceil(Math.max(duration,last)*settings.fps-1e-8)/settings.fps;
  const plan={background:settings.background,output:settings.output,width:settings.width,height:settings.height,fps:settings.fps,duration:clipDuration,mouth:settings.mouth,cues};
  mouth.validate(plan,settings.manifest);
  return plan;
}
function main(args){
  if(args.length===1&&['-h','--help'].includes(args[0])){console.log('Usage: node rhubarb-guide.js --audio VOCAL.wav --background FACE --shapes SHAPES.json --manifest PLAN.json --output CLIP.mp4 --x X --y Y --mouth-width W --mouth-height H [--recognizer pocketSphinx|phonetic] [--dialog LYRICS.txt] [--dry-run]');return 0;}
  const keys=new Set(['audio','background','shapes','manifest','output','x','y','mouth-width','mouth-height','width','height','fps','recognizer','dialog','rhubarb','ffprobe']);
  const o={width:'1920',height:'1080',fps:'30',recognizer:'pocketSphinx',rhubarb:path.join(__dirname,'third-party','rhubarb-1.14.0','rhubarb.exe'),ffprobe:'ffprobe'},seen=new Set();let dry=false;
  for(let i=0;i<args.length;i++){
    if(args[i]==='--dry-run'&&!dry){dry=true;continue;}
    const k=args[i].startsWith('--')?args[i].slice(2):'';
    if(!keys.has(k)||seen.has(k)||i+1>=args.length||args[i+1].startsWith('--'))throw Error(`Unknown, repeated or incomplete option: ${args[i]}`);
    seen.add(k);o[k]=args[++i];
  }
  for(const k of ['audio','background','shapes','manifest','output','x','y','mouth-width','mouth-height'])if(!Object.hasOwn(o,k))throw Error(`Missing --${k}`);
  if(!['pocketSphinx','phonetic'].includes(o.recognizer))throw Error('Recognizer must be pocketSphinx or phonetic');
  const n=(k,min,max)=>{const x=Number(o[k]);if(!Number.isInteger(x)||x<min||x>max)throw Error(`Invalid --${k}`);return x;};
  const audio=local(o.audio,'audio',new Set(['.wav','.ogg'])), shapeFile=local(o.shapes,'shapes mapping',new Set(['.json']));
  const manifest=local(o.manifest,'manifest',new Set(['.json']),false), output=local(o.output,'clip output',new Set(['.mp4']),false);
  const background=local(o.background,'background',new Set(['.png','.jpg','.jpeg','.webp','.bmp']));
  const executable=local(o.rhubarb,'Rhubarb executable',new Set(['.exe']));
  const dialog=o.dialog?local(o.dialog,'dialog',new Set(['.txt'])):null;
  const settings={manifest,background,output,width:n('width',16,3840),height:n('height',16,2160),fps:n('fps',1,60),mouth:{x:n('x',0,3839),y:n('y',0,2159),width:n('mouth-width',1,3840),height:n('mouth-height',1,2160)}};
  const mapping=JSON.parse(fs.readFileSync(shapeFile,'utf8'));
  // Validate all supplied shape paths before running the speech recognizer.
  if(!mapping||typeof mapping!=='object'||Array.isArray(mapping))throw Error('Shapes mapping must be an object');
  for(const [key,value] of Object.entries(mapping)){
    if(!/^[ABCDEFX]$/.test(key)||typeof value!=='string'||/onedrive/i.test(value)||/^(?:\\\\|\/\/)/.test(value)||(/^[a-z][a-z0-9+.-]*:/i.test(value)&&!/^[a-z]:[\\/]/i.test(value)))throw Error('Invalid shape mapping');
    local(path.resolve(path.dirname(shapeFile),value),`shape ${key}`,new Set(['.png','.jpg','.jpeg','.webp','.bmp']));
  }
  const probe=spawnSync(o.ffprobe,['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration','-of','json',audio],{encoding:'utf8',windowsHide:true});
  if(probe.error||probe.status!==0)throw Error('Could not read audio duration with FFprobe');
  let duration;try{duration=Number(JSON.parse(probe.stdout).format.duration);}catch{throw Error('Invalid audio duration');}
  if(!Number.isFinite(duration)||duration<=0||duration>15)throw Error('For this first version, use a vocal excerpt of at most 15 seconds');
  const tmpBase=fs.realpathSync(os.tmpdir());
  if(/onedrive/i.test(tmpBase)||/^(?:\\\\|\/\/)/.test(tmpBase))throw Error('Temporary folder is in a prohibited location');
  const tmp=fs.mkdtempSync(path.join(tmpBase,'rhubarb-guide-'));
  try{
    const result=path.join(tmp,'cues.json');
    const argv=['-q','-r',o.recognizer,'-f','json','--extendedShapes','X','--threads','2'];
    if(dialog)argv.push('-d',dialog);
    argv.push('-o',result,audio);
    const p=spawnSync(executable,argv,{encoding:'utf8',windowsHide:true,timeout:300000,maxBuffer:1024*1024});
    if(p.error||p.status!==0||!fs.existsSync(result))throw Error(`Rhubarb did not produce cues: ${p.error?.message||p.stderr.trim()}`);
    const plan=convert(JSON.parse(fs.readFileSync(result,'utf8')),mapping,path.dirname(shapeFile),settings);
    if(!dry)fs.writeFileSync(manifest,JSON.stringify(plan,null,2)+'\n',{encoding:'utf8',flag:'wx'});
    console.log(JSON.stringify({mode:dry?'dry-run':'created',manifest,cues:plan.cues.length,duration:plan.duration,recognizer:o.recognizer,apiCalls:0,note:'Speech-based mouth shapes, not guaranteed singing alignment; review before rendering.'},null,2));
  }finally{fs.rmSync(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
  return 0;
}
if(require.main===module){try{process.exitCode=main(process.argv.slice(2));}catch(e){console.error(`Error: ${e.message}`);process.exitCode=1;}}
module.exports={convert,main};
