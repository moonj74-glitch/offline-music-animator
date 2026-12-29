#!/usr/bin/env node
'use strict';

// Local SadTalker portrait animation: explicit short job, no API, no GUI.
const fs = require('node:fs');
const {supervise} = require('./supervise');
const {stageVideo} = require('./stage-video');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const DEFAULT_LAB = 'C:\\Users\\jason\\api-programs\\gpu-animation-lab';
const FFMPEG_DIR = 'C:\\Program Files\\PySceneDetect';
const FFPROBE = 'C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin\\ffprobe.exe';
const NVIDIA_SMI = 'C:\\Windows\\System32\\nvidia-smi.exe';
function fail(s) { throw Error(s); }
function localFile(value, label, extensions, mustExist) {
  if(typeof value !== 'string'||!value.trim()||value.includes('\0')||/onedrive/i.test(value)||/^(?:\\\\|\/\/)/.test(value)||(/^[a-z][a-z0-9+.-]*:/i.test(value)&&!/^[a-z]:[\\/]/i.test(value)))fail(`${label} must be a local path outside OneDrive`);
  const full=path.resolve(value);
  if(/onedrive/i.test(full)||!extensions.has(path.extname(full).toLowerCase()))fail(`${label} has a prohibited location or unsupported extension`);
  const actual=mustExist?fs.realpathSync(full):path.join(fs.realpathSync(path.dirname(full)),path.basename(full));
  if(/onedrive/i.test(actual)||/^(?:\\\\|\/\/)/.test(actual))fail(`${label} resolves to a prohibited location`);
  if(!actual.toLowerCase().startsWith('c:\\users\\jason\\')||actual.slice(2).includes(':'))fail('Use files inside the approved user folder');
  if(mustExist&&!fs.statSync(actual).isFile())fail(`${label} must be a file`);
  if(!mustExist&&fs.existsSync(actual))fail(`${label} already exists; choose another name`);
  return actual;
}
function parseArgs(args) {
  const o={run:false}; const seen=new Set(); let dry=false;
  for(let i=0;i<args.length;i++) {
    if(args[i]==='--run'&&!o.run&&!dry){o.run=true;continue;}
    if(args[i]==='--dry-run'&&!o.run&&!dry){dry=true;continue;}
    const k=args[i].startsWith('--')?args[i].slice(2):'';
    if(!['image','audio','output'].includes(k)||seen.has(k)||i+1>=args.length||args[i+1].startsWith('--'))fail(`Unknown, repeated or incomplete option: ${args[i]}`);
    seen.add(k);o[k]=args[++i];
  }
  for(const k of ['image','audio','output'])if(!o[k])fail(`Missing --${k}`);
  return o;
}
function safeEnv(source=process.env,lab=DEFAULT_LAB) {
  const env={};
  for(const k of ['SystemRoot','SYSTEMROOT','WINDIR','COMSPEC','PATHEXT','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS','USERPROFILE','LOCALAPPDATA','APPDATA']) if(source[k]) env[k]=source[k];
  const existing=String(source.PATH||source.Path||'').split(path.delimiter).filter(p=>p&&!/onedrive/i.test(p)&&!/^(?:\\\\|\/\/)/.test(p));
  env.PATH=[FFMPEG_DIR,...existing].join(path.delimiter);
  Object.assign(env,{PYTHONPATH:path.join(lab,'env','Lib','site-packages'),OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1',PYTHONNOUSERSITE:'1',PYTHONUNBUFFERED:'1',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',PIP_NO_INDEX:'1',HTTP_PROXY:'http://127.0.0.1:9',HTTPS_PROXY:'http://127.0.0.1:9',NO_PROXY:'',TEMP:path.join(lab,'temp'),TMP:path.join(lab,'temp'),TORCH_HOME:path.join(lab,'torch-cache'),HF_HOME:path.join(lab,'hf-cache'),NUMBA_CACHE_DIR:path.join(lab,'numba-cache'),MPLCONFIGDIR:path.join(lab,'matplotlib-cache')});
  return env;
}
function validatePaths(o) {
  const image=localFile(o.image,'image',new Set(['.png','.jpg','.jpeg']),true);
  const audio=localFile(o.audio,'audio',new Set(['.wav']),true);
  const output=localFile(o.output,'output',new Set(['.mp4']),false);
  const probe=spawnSync(FFPROBE,['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=codec_type','-of','json',audio],{encoding:'utf8',windowsHide:true,timeout:15000});
  if(probe.error||probe.status!==0)fail('Cannot read the WAV audio with FFprobe');
  let info;try{info=JSON.parse(probe.stdout);}catch{fail('FFprobe returned invalid audio metadata');}
  const seconds=Number(info?.format?.duration);
  if(!Number.isFinite(seconds)||seconds<1||seconds>10||!info.streams?.some(s=>s.codec_type==='audio'))fail('Choose a WAV audio excerpt between 1 and 10 seconds');
  return {image,audio,output,seconds,run:!!o.run};
}
function parseGpuNumbers(output, count) {
  if (typeof output !== 'string') fail('GPU status is missing');
  const rows=output.trim().split(/\r?\n/);
  if (rows.length!==1) fail('GPU status must contain exactly one device');
  const fields=rows[0].split(',').map(x=>x.trim());
  if(fields.length!==count||fields.some(x=>!/^\d+(?:\.\d+)?$/.test(x)))fail('GPU status contains an empty or invalid value');
  const values=fields.map(Number);
  if(values.some(x=>!Number.isFinite(x)))fail('GPU status contains an invalid value');
  return values;
}
function gpuCheck() {
  const p=spawnSync(NVIDIA_SMI,['--query-gpu=memory.free,utilization.gpu,temperature.gpu','--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true,timeout:10000});
  if(p.error||p.status!==0)fail('NVIDIA GPU status is unavailable; stopped without running');
  let vals;try{vals=parseGpuNumbers(p.stdout,3);}catch{fail('Cannot verify GPU status; stopped without running');}
  if(vals[1]>100||vals[2]>120)fail('GPU status is outside a plausible range; stopped without running');
  if(vals[0]<3000||vals[1]>=70||vals[2]>=83)fail(`GPU is busy or hot (free ${vals[0]} MiB, load ${vals[1]}%, ${vals[2]} C); try later`);
  return {freeMiB:vals[0],utilizationPercent:vals[1],temperatureC:vals[2]};
}
function required(lab) {
  const files=['python/cpython-3.10-windows-x86_64-none/python.exe','env/Lib/site-packages/torch/__init__.py','SadTalker/inference.py'];
  for(const name of files)if(!fs.existsSync(path.join(lab,name)))fail(`Local GPU model is incomplete: missing ${name}`);
  const sizes={'SadTalker/checkpoints/SadTalker_V0.0.2_256.safetensors':725066984,'SadTalker/checkpoints/mapping_00229-model.pth.tar':155521183,'SadTalker/gfpgan/weights/alignment_WFLW_4HG.pth':193670248,'SadTalker/gfpgan/weights/detection_Resnet50_Final.pth':109497761};
  for(const [name,size] of Object.entries(sizes))if(!fs.existsSync(path.join(lab,name))||fs.statSync(path.join(lab,name)).size!==size)fail(`Local GPU model is incomplete or damaged: ${name}`);
}
async function main(args) {
  if(args.length===1&&['-h','--help'].includes(args[0])){console.log('Usage: node gpu-face.js --image FACE.png --audio VOCAL.wav --output NEW.mp4 [--run]\nPreview is the default. --run makes a short local GPU portrait clip. WAV must be 1–10 seconds.');return 0;}
  const options=parseArgs(args);
  if(options.run)fail('NOT ANIMATION: single-portrait synthesis refused; supply drawn frames');
  const p=validatePaths(options),lab=fs.realpathSync(DEFAULT_LAB);
  if(/onedrive/i.test(lab)||/^(?:\\\\|\/\/)/.test(lab))fail('GPU lab resolves to a prohibited location');
  required(lab);
  if(!p.run){console.log(JSON.stringify({mode:'dry-run',image:p.image,audio:p.audio,output:p.output,seconds:p.seconds,apiCalls:0,note:'Nothing rendered. Add --run to start a GPU job.'},null,2));return 0;}
  const gpu=gpuCheck(), env=safeEnv(process.env,lab), python=path.join(lab,'python','cpython-3.10-windows-x86_64-none','python.exe');
  const space=fs.statfsSync(lab);
  if(space.bavail*space.bsize<5*1024**3)fail('Less than 5 GB is free on the model drive; stopped without running');
  const runs=path.join(lab,'runs');fs.mkdirSync(runs,{recursive:true});
  const actualRuns=fs.realpathSync(runs);
  if(!actualRuns.toLowerCase().startsWith(lab.toLowerCase()+path.sep)||/onedrive/i.test(actualRuns))fail('GPU work folder is outside the local lab');
  const lock=path.join(actualRuns,'gpu-face.lock');
  if(fs.existsSync(lock))fail('Inspect running processes and the existing GPU lock before proceeding');
  const checkTemperature = () => {
    const status=spawnSync(NVIDIA_SMI,['--query-gpu=temperature.gpu','--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true,timeout:5000,env});
    if(status.error||status.status!==0)fail('GPU temperature query failed or timed out');
    const temp=parseGpuNumbers(status.stdout,1)[0];
    if(temp>120)fail('GPU temperature is invalid');
    if(temp>=87)fail('GPU reached '+temp+' C (limit 87 C)');
  };
  {
    const job=fs.mkdtempSync(path.join(actualRuns,'job-'));
    console.log(`Starting a local GPU portrait test. Temporary working files remain in ${job}`);
    const engine=path.join(lab,'SadTalker');
    const argv=['-u','inference.py','--driven_audio',p.audio,'--source_image',p.image,'--checkpoint_dir',path.join(engine,'checkpoints'),'--result_dir',job,'--size','256','--batch_size','1','--still','--preprocess','crop','--verbose'];
    const config={python,env,cwd:engine,lock,checkTemperature};
    await supervise({...config,log:path.join(job,'cuda.log'),timeout:60000,
      argv:['-c','import torch,sys; sys.exit(0 if torch.cuda.is_available() else 3)']});
    gpuCheck();
    await supervise({...config,log:path.join(job,'model.log'),timeout:600000,argv});
    const outputs=fs.readdirSync(job).filter(n=>n.toLowerCase().endsWith('.mp4')).map(n=>path.join(job,n));
    if(outputs.length!==1||!fs.statSync(outputs[0]).size)fail('Local model did not produce exactly one nonempty video');
    const duration=await stageVideo(p.output,part=>{
      fs.copyFileSync(outputs[0],part,fs.constants.COPYFILE_EXCL);
      const check=spawnSync(FFPROBE,['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=codec_type,start_time,duration','-of','json',part],{encoding:'utf8',windowsHide:true,timeout:15000});
      if(check.error||check.status!==0)fail('Generated clip could not be verified');
      let meta;try{meta=JSON.parse(check.stdout);}catch{fail('Generated clip metadata is invalid');}
      const duration=Number(meta?.format?.duration);
      if(!Number.isFinite(duration)||Math.abs(duration-p.seconds)>0.5||!meta.streams?.some(s=>s.codec_type==='video')||!meta.streams?.some(s=>s.codec_type==='audio'))fail('Generated clip has unexpected duration or missing video/audio');
      for(const kind of ['audio','video']){
        const stream=meta.streams.find(s=>s.codec_type===kind);
        const start=Number(stream.start_time),length=Number(stream.duration);
        if(!Number.isFinite(start)||Math.abs(start)>0.08||!Number.isFinite(length)||Math.abs(length-p.seconds)>0.12)fail('Incomplete generated '+kind+' stream');
      }
      return duration;
    });
    console.log(JSON.stringify({mode:'complete',output:p.output,seconds:duration,gpu,apiCalls:0,workFolder:job},null,2));
    return 0;
  }
}
if(require.main===module){main(process.argv.slice(2)).then(code=>{process.exitCode=code;}).catch(e=>{console.error(`Error: ${e.message}`);process.exitCode=1;});}
module.exports={main,parseArgs,validatePaths,safeEnv,parseGpuNumbers,gpuCheck};
