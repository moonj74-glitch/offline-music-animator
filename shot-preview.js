#!/usr/bin/env node
'use strict';
// Make a short, reversible local preview of a proposed motion replacement.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawn, spawnSync} = require('node:child_process');
const BIN = 'C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin';
const ffmpeg = path.join(BIN, 'ffmpeg.exe'), ffprobe = path.join(BIN, 'ffprobe.exe');
const childEnv = { SystemRoot: process.env.SystemRoot || 'C:\\Windows', PATH: BIN + ';C:\\Windows\\System32' };
const fail = message => { throw Error(message); };
function selected(p, output) {
  if (!p || !path.isAbsolute(p) || /onedrive/i.test(p) || /^(?:\\\\|\/\/)/.test(p) || p.includes('\0') || p.replace(/^[a-z]:/i, '').includes(':')) fail('Select an absolute local path outside OneDrive.');
  const real = output ? path.join(fs.realpathSync(path.dirname(p)), path.basename(p)) : fs.realpathSync(p);
  if (/onedrive/i.test(real) || /^(?:\\\\|\/\/)/.test(real)) fail('Path resolves to a prohibited location.');
  const root = fs.realpathSync('C:\\Users\\jason');
  const relative = path.relative(root.toLowerCase(), real.toLowerCase());
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) fail('Path must resolve inside C:\\Users\\jason.');
  if (output && (path.extname(real).toLowerCase() !== '.mp4' || fs.existsSync(real))) fail('Output must be a new .mp4 file.');
  if (!output && !fs.statSync(real).isFile()) fail('Input must be a file.');
  return real;
}
function parse(args) {
  const result = { run: false, before: 2, after: 2, 'motion-start': 0, encoder: 'libx264' }, seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (seen.has(key)) fail('Repeated option.');
    seen.add(key);
    if (key === '--run') { result.run = true; continue; }
    if (!['--video','--motion','--output','--at','--duration','--before','--after','--motion-start','--fade','--encoder'].includes(key) || !args[i+1] || args[i+1].startsWith('--')) fail('Unknown or incomplete option.');
    result[key.slice(2)] = args[++i];
  }
  if (!result.video || !result.motion || !result.output || result.at === undefined || result.duration === undefined) fail('Missing required option; see --help.');
  for (const key of ['at','duration','before','after','motion-start',...(result.fade===undefined?[]:['fade'])]) {
    if (typeof result[key]==='string' && !result[key].trim()) fail('Missing time value.');
    result[key] = Number(result[key]);
    if (!Number.isFinite(result[key])) fail('Times must be finite numbers.');
  }
  if (result.at < 0 || result.before < 0 || result.after < 0 || result.duration <= 0 || result.duration > 10 || result.duration + result.before + result.after > 30) fail('Use a motion duration up to 10 seconds and a preview up to 30 seconds.');
  result.fade ??= Math.min(.25,result.duration/4);
  if(result['motion-start']<0||result.fade<0||result.fade>result.duration/2) fail('Use a nonnegative motion start and fades no longer than half the shot.');
  if (!['libx264','h264_nvenc'].includes(result.encoder)) fail('Encoder must be libx264 or h264_nvenc.');
  return result;
}
function probe(p) {
  const r = spawnSync(ffprobe, ['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=start_time,duration:stream=codec_type,width,height,start_time,duration','-of','json',p], {encoding:'utf8', windowsHide:true, timeout:15000, env:childEnv});
  if (r.error || r.status !== 0) fail('Unable to inspect selected media.');
  let info; try { info = JSON.parse(r.stdout); } catch { fail('Invalid media metadata.'); }
  const duration = Number(info.format?.duration), video = info.streams?.find(s => s.codec_type === 'video'), audio=info.streams?.find(s=>s.codec_type==='audio');
  if (!Number.isFinite(duration) || !video || !Number.isInteger(video.width) || !Number.isInteger(video.height)) fail('Selected media needs a video stream and known duration.');
  const origin=Number(info.format?.start_time || 0);
  function interval(stream) {
    if(!stream) return null;
    const start=Number(stream.start_time), length=Number(stream.duration);
    if(!Number.isFinite(origin)||!Number.isFinite(start)||!Number.isFinite(length)||length<=0)fail('A stream has no reliable start or duration; cannot safely preview it.');
    return {start:start-origin,end:start-origin+length};
  }
  return {duration, width:video.width, height:video.height, video:interval(video), audio:interval(audio)};
}
function covers(stream,start,end,tolerance=0.05) { return stream && stream.start<=start+tolerance && stream.end>=end-tolerance; }
function prepare(args) {
  const p = parse(args);
  p.video = selected(p.video, false); p.motion = selected(p.motion, false); p.output = selected(p.output, true);
  const base = probe(p.video), motion = probe(p.motion);
  if (!base.audio) fail('The source video must contain its soundtrack.');
  if (base.width % 2 || base.height % 2) fail('The source dimensions must be even.');
  p.before = Math.min(p.before, p.at);
  p.start = p.at - p.before;
  p.length = p.before + p.duration + p.after;
  if (p.at + p.duration + p.after > base.duration + 0.001 || p['motion-start']+p.duration > motion.duration + 0.001) fail('The selected interval exceeds the available media.');
  if (!covers(base.video,p.start,p.start+p.length) || !covers(base.audio,p.start,p.start+p.length) || !covers(motion.video,p['motion-start'],p['motion-start']+p.duration)) fail('The selected video or audio stream does not cover the full requested interval.');
  const fades = p.fade ? `,fade=t=in:st=0:d=${p.fade}:alpha=1,fade=t=out:st=${p.duration-p.fade}:d=${p.fade}:alpha=1` : '';
  const f = `[0:v]setpts=PTS-STARTPTS[base];[1:v]trim=duration=${p.duration},setpts=PTS-STARTPTS,scale=${base.width}:${base.height}:force_original_aspect_ratio=increase,crop=${base.width}:${base.height},setsar=1,format=rgba${fades},setpts=PTS+${p.before}/TB[patch];[base][patch]overlay=eof_action=pass:shortest=0:format=auto,format=yuv420p[out]`;
  p.command = ['-hide_banner','-loglevel','error','-nostdin','-n','-threads','2','-protocol_whitelist','file,pipe','-ss',String(p.start),'-i',p.video,'-protocol_whitelist','file,pipe','-ss',String(p['motion-start']),'-i',p.motion,'-filter_complex',f,'-map','[out]','-map','0:a:0','-t',String(p.length),'-c:v',p.encoder,...(p.encoder==='h264_nvenc'?['-preset','p4','-cq','20']:['-preset','veryfast','-crf','20']),'-c:a','copy','-movflags','+faststart',p.output];
  return p;
}
async function main(args) {
  if (args.length === 1 && ['-h','--help'].includes(args[0])) { console.log('Local short motion-shot preview; no API.\nUsage: node music-video.js shot-preview --video EXISTING.mp4 --motion SHOT.mp4 --at SECONDS --duration SECONDS --output NEW.mp4 [--before 2] [--after 2] [--motion-start SECONDS] [--fade SECONDS] [--encoder h264_nvenc] [--run]\nPreview only by default. The source audio is stream-copied; output is a test, not a release master.'); return; }
  const p = prepare(args);
  if (!p.run) { console.log(JSON.stringify({mode:'dry-run',start:p.start,seconds:p.length,patchAt:p.at,patchSeconds:p.duration,motionStart:p['motion-start'],fade:p.fade,output:p.output,apiCalls:0},null,2)); return; }
  if (p.encoder === 'h264_nvenc') require('./gpu-face').gpuCheck();
  const result = await require('./stage-video').stageVideo(p.output,async part=>{
    p.command[p.command.length-1]=part;
    let timedOut=false;
    const code = await new Promise((resolve,reject) => {
      const child = spawn(ffmpeg,p.command,{windowsHide:true,stdio:'inherit',env:childEnv});
      try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
      const timer = setTimeout(()=>{timedOut=true; child.kill();}, 180000);
      child.once('error', e=>{clearTimeout(timer);reject(e);});
      child.once('close', status=>{clearTimeout(timer);resolve(status);});
    });
    if (timedOut || code !== 0) fail('Render failed before delivery.');
    const result = probe(part);
    if (!covers(result.video,0,p.length,0.12) || !covers(result.audio,0,p.length,0.12) || Math.abs(result.duration - p.length) > 0.2) fail('Output verification failed; no video delivered.');
    return result;
  });
  console.log(JSON.stringify({mode:'complete',output:p.output,seconds:result.duration,apiCalls:0},null,2));
}
if (require.main === module) main(process.argv.slice(2)).catch(e=>{ console.error(`Error: ${e.message}`); process.exitCode=1; });
module.exports = {parse, selected, prepare, covers};
