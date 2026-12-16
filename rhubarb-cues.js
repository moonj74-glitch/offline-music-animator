#!/usr/bin/env node
'use strict';
// Extract local, reviewable mouth timing without requiring character artwork.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {spawnSync}=require('node:child_process');
const base='C:\\Users\\jason', bin='C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin';
const rhubarb=path.join(__dirname,'third-party','rhubarb-1.14.0','rhubarb.exe');
const env={SystemRoot:process.env.SystemRoot||'C:\\Windows',PATH:bin+';C:\\Windows\\System32',TEMP:'C:\\Users\\jason\\AppData\\Local\\Temp',TMP:'C:\\Users\\jason\\AppData\\Local\\Temp'};
function fail(s){throw Error(s);}
function local(p,ext,exists=true){
  if(!p||!path.isAbsolute(p)||/onedrive/i.test(p)||/^(?:\\\\|\/\/)/.test(p)||p.includes('\0')||p.replace(/^[a-z]:/i,'').includes(':'))fail('Use absolute paths inside C:\\Users\\jason, outside OneDrive.');
  const actual=exists?fs.realpathSync(p):path.join(fs.realpathSync(path.dirname(p)),path.basename(p));
  const relative=path.relative(fs.realpathSync(base).toLowerCase(),actual.toLowerCase());
  if(/onedrive/i.test(actual)||/^(?:\\\\|\/\/)/.test(actual)||relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))fail('Path resolves outside the approved user folder.');
  if(!ext.includes(path.extname(actual).toLowerCase()))fail('Unsupported file extension.');
  if(exists&&!fs.statSync(actual).isFile())fail('Input must be a file.');
  if(!exists&&fs.existsSync(actual))fail('Output already exists.');
  return actual;
}
function parse(args){
  const v={run:false,recognizer:'phonetic'},seen=new Set();
  for(let i=0;i<args.length;i++){
    const k=args[i];if(seen.has(k))fail('Repeated option.');seen.add(k);
    if(k==='--run'){v.run=true;continue;}
    if(!['--audio','--output','--dialog','--recognizer'].includes(k)||!args[i+1]||args[i+1].startsWith('--'))fail('Invalid option; see --help.');
    v[k.slice(2)]=args[++i];
  }
  if(!v.audio||!v.output||!['phonetic','pocketSphinx'].includes(v.recognizer))fail('Audio, new output and a supported recognizer are required.');
  return v;
}
function main(args){
  if(args.length===1&&['--help','-h'].includes(args[0])){console.log('Extract approximate mouth cues locally without artwork.\nUsage: node music-video.js rhubarb-cues --audio VOCAL.wav --output NEW.json [--recognizer phonetic|pocketSphinx] [--dialog WORDS.txt] [--run]\nPreview is the default. Cues require human review, especially for singing.');return;}
  const p=parse(args),audio=local(p.audio,['.wav','.ogg']),output=local(p.output,['.json'],false),dialog=p.dialog?local(p.dialog,['.txt']):null;
  const probe=spawnSync(path.join(bin,'ffprobe.exe'),['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration','-of','json',audio],{env,encoding:'utf8',windowsHide:true,timeout:15000});
  if(probe.error||probe.status!==0)fail('Cannot inspect audio.');
  let seconds;try{seconds=Number(JSON.parse(probe.stdout).format.duration);}catch{fail('Invalid audio metadata.');}
  if(!Number.isFinite(seconds)||seconds<=0||seconds>15)fail('Use an audio excerpt up to 15 seconds.');
  if(!fs.existsSync(rhubarb))fail('The bundled Rhubarb executable is missing.');
  if(!p.run){console.log(JSON.stringify({mode:'dry-run',seconds,output,apiCalls:0},null,2));return;}
  const temp=fs.realpathSync(os.tmpdir());
  if(/onedrive/i.test(temp)||/^(?:\\\\|\/\/)/.test(temp))fail('Temporary directory is prohibited.');
  const dir=fs.mkdtempSync(path.join(temp,'animator-cues-'));
  try{
    const raw=path.join(dir,'cues.json'),argv=['-q','-r',p.recognizer,'-f','json','--extendedShapes','X','--threads','2'];
    if(dialog)argv.push('-d',dialog);argv.push('-o',raw,audio);
    const result=spawnSync(rhubarb,argv,{env,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:1024*1024});
    if(result.error||result.status!==0||!fs.existsSync(raw))fail('Local recognizer failed or timed out.');
    const data=JSON.parse(fs.readFileSync(raw,'utf8'));
    if(!data.metadata||!Array.isArray(data.mouthCues)||!data.mouthCues.length)fail('No valid cues returned.');
    fs.copyFileSync(raw,output,fs.constants.COPYFILE_EXCL);
    console.log(JSON.stringify({mode:'complete',output,seconds,cues:data.mouthCues.length,apiCalls:0,note:'Approximate speech cues; singing and musical accompaniment require human review.'},null,2));
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
}
if(require.main===module){try{main(process.argv.slice(2));}catch(e){console.error(`Error: ${e.message}`);process.exitCode=1;}}
module.exports={parse,local};
