#!/usr/bin/env node
'use strict';
// Offline, manually timed mouth overlays; no model or API is called.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function object(v, label, allowed) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error(`${label} must be an object`);
  for (const k of Object.keys(v)) if (!allowed.includes(k)) throw Error(`Unknown ${label} field: ${k}`);
  for (const k of allowed) if (!Object.hasOwn(v,k)) throw Error(`Missing ${label} field: ${k}`);
}
function num(v, label, min, max, integer = false) {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || integer && !Number.isInteger(v)) throw Error(`${label} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}`);
  return v;
}
function safePath(v, base, label, input, ext) {
  if (typeof v !== 'string' || !v.trim() || v.includes('\0') || /^(?:\\\\|\/\/)/.test(v) || (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[a-z]:[\\/]/i.test(v))) throw Error(`${label} must be a local file path`);
  const resolved = path.resolve(base, v);
  if (/onedrive/i.test(resolved) || !ext.has(path.extname(resolved).toLowerCase())) throw Error(`${label} is prohibited or has an unsupported extension`);
  const actual = input ? fs.realpathSync(resolved) : path.join(fs.realpathSync(path.dirname(resolved)), path.basename(resolved));
  if (/onedrive/i.test(actual) || /^(?:\\\\|\/\/)/.test(actual)) throw Error(`${label} resolves to a prohibited location`);
  if (input && !fs.statSync(actual).isFile()) throw Error(`${label} must be a file`);
  if (!input && fs.existsSync(actual)) throw Error('Output exists; choose a new filename');
  return actual;
}
function validate(doc, file) {
  object(doc, 'plan', ['background','output','width','height','fps','duration','mouth','cues']);
  const width = num(doc.width,'width',16,3840,true), height = num(doc.height,'height',16,2160,true), fps = num(doc.fps,'fps',1,60,true);
  if (width % 2 || height % 2) throw Error('width and height must be even');
  const duration = num(doc.duration,'duration',1/fps,3600);
  const frames = Math.round(duration * fps);
  if (Math.abs(frames / fps - duration) > 1e-7) throw Error('duration must align to a whole frame');
  object(doc.mouth, 'mouth', ['x','y','width','height']);
  const x = num(doc.mouth.x,'mouth.x',0,width-1,true), y = num(doc.mouth.y,'mouth.y',0,height-1,true);
  const mw = num(doc.mouth.width,'mouth.width',1,width,true), mh = num(doc.mouth.height,'mouth.height',1,height,true);
  if (x + mw > width || y + mh > height) throw Error('Mouth rectangle must fit within the image');
  const base = path.dirname(file), images = new Set(['.png','.jpg','.jpeg','.webp','.bmp']);
  const background = safePath(doc.background,base,'background',true,images);
  const output = safePath(doc.output,base,'output',false,new Set(['.mp4']));
  if (!Array.isArray(doc.cues) || doc.cues.length < 1 || doc.cues.length > 300) throw Error('Provide between 1 and 300 explicitly timed mouth cues');
  let last = 0;
  const cues = doc.cues.map((cue,i) => {
    object(cue, `cues[${i}]`, ['start','end','image']);
    const start = num(cue.start,`cues[${i}].start`,0,duration), end = num(cue.end,`cues[${i}].end`,0,duration);
    if (start < last || start >= end) throw Error(`cues[${i}] must not overlap and must have positive duration`);
    last = end;
    return { start,end,image:safePath(cue.image,base,`cues[${i}].image`,true,images) };
  });
  if (new Set(cues.map(c => c.image)).size > 50) throw Error('Use at most 50 different mouth images');
  return { width,height,fps,duration,frames,background,output,mouth:{x,y,width:mw,height:mh},cues };
}
function command(p, output) {
  const args = ['-hide_banner','-loglevel','error','-nostdin','-n','-filter_complex_threads','1','-protocol_whitelist','file,pipe','-loop','1','-framerate',String(p.fps),'-i',p.background];
  const images = [...new Set(p.cues.map(c => c.image))]; // each picture once, however often it is shown
  for (const image of images) args.push('-protocol_whitelist','file,pipe','-loop','1','-framerate',String(p.fps),'-i',image);
  const filters = [`[0:v]scale=${p.width}:${p.height}:force_original_aspect_ratio=increase,crop=${p.width}:${p.height},setsar=1[base]`];
  images.forEach((image,i) => {
    const when = p.cues.filter(c => c.image === image).map(c => `gte(t,${c.start})*lt(t,${c.end})`).join('+');
    filters.push(`[${i+1}:v]scale=${p.mouth.width}:${p.mouth.height}:force_original_aspect_ratio=decrease,format=rgba,pad=${p.mouth.width}:${p.mouth.height}:(ow-iw)/2:(oh-ih)/2:color=black@0[m${i}]`);
    filters.push(`[${i === 0 ? 'base' : `v${i-1}`}][m${i}]overlay=${p.mouth.x}:${p.mouth.y}:enable='${when}'[v${i}]`);
  });
  args.push('-filter_complex',filters.join(';'),'-map',`[v${images.length-1}]`,'-frames:v',String(p.frames),'-an','-map_metadata','-1','-c:v','libx264','-pix_fmt','yuv420p','-r',String(p.fps),'-movflags','+faststart',output);
  return args;
}
function main(argv) {
  if (argv.length === 1 && ['--help','-h'].includes(argv[0])) { console.log('Usage: node mouth-animator.js PLAN.json [--dry-run] [--ffmpeg PATH]'); return 0; }
  if (!argv.length || argv[0].startsWith('-')) throw Error('Supply a JSON plan.');
  const file = safePath(argv[0],process.cwd(),'plan',true,new Set(['.json']));
  let expect, dry = false, ffmpeg = 'ffmpeg', custom = false;
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--dry-run' && !dry) dry = true;
    else if(argv[i]==='--expect'&&!expect&&/^[0-9a-f]{64}$/.test(argv[i+1]||''))expect=argv[++i];
    else if (argv[i] === '--ffmpeg' && !custom && i + 1 < argv.length) { custom = true; ffmpeg = argv[++i]; }
    else throw Error(`Unknown or incomplete option: ${argv[i]}`);
  }
  const raw=fs.readFileSync(file),doc=JSON.parse(raw);
  const {approval,...plan}=doc;
  if('approval' in doc && approval!=='required')throw Error('Unknown approval policy');
  const p=validate(plan,file);
  const pin=b=>require('./pin')(b,[p.background,...new Set(p.cues.map(c=>c.image))]);
  if (!dry && (approval || expect) && (!expect||pin(raw)!==expect))throw Error('Missing or wrong approved mouth job');
  if(!dry&&!expect)console.warn('Legacy mouth render: no approval checked.');
  if (dry) { console.log(JSON.stringify({mode:'dry-run',jobSHA256:pin(raw),cues:p.cues.length,duration:p.duration,output:p.output,apiCalls:0},null,2)); return 0; }
  if(expect)return require('./checked-job').staged(p.output,async(part,run)=>{
    await run(ffmpeg,command(p,part));
    require('./animator').verifyMovie(part,ffmpeg,p.frames,p.fps,p.width,p.height,true);
    if(pin(fs.readFileSync(file))!==expect)throw Error('Approved mouth job changed');
  }).then(()=>{console.log('Created silent drawing cuts:',p.output);return 0;});
  const temp = fs.mkdtempSync(path.join(path.dirname(p.output),'.mouth-'));
  try {
    const rendered = path.join(temp,'mouth.mp4');
    const result = spawnSync(ffmpeg,command(p,rendered),{stdio:'inherit',windowsHide:true});
    if (result.error) throw Error(`Could not start FFmpeg: ${result.error.message}`);
    if (result.status !== 0 || !fs.existsSync(rendered) || !fs.statSync(rendered).size) throw Error('FFmpeg did not produce a clip');
    require('./animator').verifyMovie(rendered,ffmpeg,p.frames,p.fps,p.width,p.height,true);
    fs.linkSync(rendered,p.output);
  } finally { fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:200}); }
  console.log(`Created silent mouth-animation clip ${p.output}. Add it to a video project with the song separately.`);
  return 0;
}
if(require.main===module)Promise.resolve().then(()=>main(process.argv.slice(2))).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports = { validate, command, main };
