#!/usr/bin/env node
'use strict';

// Offline, explicitly timed lyric captions for an already-rendered MP4.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { publish, workFolder } = require('./animator');

function approvedPath(value, input, extensions) {
  if (typeof value !== 'string' || !value || /\0/.test(value) || /^(?:\\\\|\/\/)/.test(value) || /^(?:[a-z][a-z0-9+.-]*:)/i.test(value) && !/^[a-z]:[\\/]/i.test(value)) throw Error('Use a local file path, not a network path or URL.');
  const absolute = path.resolve(value);
  if (/onedrive/i.test(absolute) || !extensions.has(path.extname(absolute).toLowerCase())) throw Error('Prohibited location or unsupported file type.');
  const actual = input ? fs.realpathSync(absolute) : path.join(fs.realpathSync(path.dirname(absolute)), path.basename(absolute));
  if (/onedrive/i.test(actual) || /^(?:\\\\|\/\/)/.test(actual)) throw Error('The resolved path is in a prohibited location.');
  if (input && !fs.statSync(actual).isFile()) throw Error('Input must be a file.');
  if (!input && fs.existsSync(actual)) throw Error('Output already exists; choose a new filename.');
  return actual;
}
function timestamp(value) {
  const m = /^(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})$/.exec(value.trim());
  if (!m || +m[2] > 59 || +m[3] > 59) throw Error(`Invalid SRT time: ${value}`);
  return (+m[1] * 3600 + +m[2] * 60 + +m[3]) * 1000 + +m[4];
}
function parseSrt(text) {
  if (typeof text !== 'string' || text.length > 1000000) throw Error('Invalid or oversized SRT file.');
  const blocks = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/);
  const cues = blocks.map((block, index) => {
    const lines = block.split('\n');
    if (/^\d+$/.test(lines[0].trim())) lines.shift();
    const times = /^(\S+)\s*-->\s*(\S+)\s*$/.exec(lines.shift() || '');
    if (!times || !lines.length) throw Error(`Invalid SRT cue ${index + 1}.`);
    const start = timestamp(times[1]), end = timestamp(times[2]);
    if (start >= end || end > 7200000) throw Error(`Invalid timing in cue ${index + 1}.`);
    const content = lines.join('\n').replace(/<[^>]*>/g, '').trim();
    if (!content) throw Error(`Empty SRT cue ${index + 1}.`);
    return { start, end, text: content };
  });
  if (!cues.length || cues.length > 5000) throw Error('SRT must contain 1 to 5000 cues.');
  return cues;
}
function assTime(ms) {
  const cs = Math.round(ms / 10);
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2,'0')}:${String(Math.floor(cs / 100) % 60).padStart(2,'0')}.${String(cs % 100).padStart(2,'0')}`;
}
function asAss(cues) {
  const header = `[Script Info]\nScriptType: v4.00+\nPlayResX: 1920\nPlayResY: 1080\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,Arial,58,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3,1,2,100,100,90,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
  return header + cues.map(c => `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Default,,0,0,0,,${c.text.replace(/[{}\\]/g, '').replace(/\n/g, '\\N')}`).join('\n') + '\n';
}
function main(argv) {
  if (argv.length === 1 && ['-h','--help'].includes(argv[0])) {
    console.log('Usage: node captions.js INPUT.mp4 LYRICS.srt OUTPUT.mp4 [--dry-run] [--ffmpeg PATH]');
    return 0;
  }
  if (argv.length < 3) throw Error('Provide input MP4, timed SRT lyrics, and a new output MP4.');
  const video = approvedPath(argv[0], true, new Set(['.mp4']));
  const lyrics = approvedPath(argv[1], true, new Set(['.srt']));
  const output = approvedPath(argv[2], false, new Set(['.mp4']));
  let ffmpeg = 'ffmpeg', dry = false, seenFfmpeg = false;
  for (let i = 3; i < argv.length; i++) {
    if (argv[i] === '--dry-run' && !dry) dry = true;
    else if (argv[i] === '--ffmpeg' && !seenFfmpeg && i + 1 < argv.length) { seenFfmpeg = true; ffmpeg = argv[++i]; }
    else throw Error(`Unknown or incomplete option: ${argv[i]}`);
  }
  if (/[\\/]/.test(ffmpeg)) ffmpeg = path.resolve(ffmpeg); // FFmpeg is started from another folder below
  const cues = parseSrt(fs.readFileSync(lyrics, 'utf8'));
  if (dry) { console.log(JSON.stringify({ mode: 'dry-run', cues: cues.length, video, lyrics, output, apiCalls: 0 }, null, 2)); return 0; }
  const temp = workFolder(output, '.captions-');
  try {
    fs.writeFileSync(path.join(temp, 'captions.ass'), asAss(cues), 'utf8');
    const rendered = path.join(temp, 'captioned.mp4');
    const args = ['-hide_banner','-loglevel','error','-xerror','-nostdin','-n','-protocol_whitelist','file,pipe','-i',video,'-vf','ass=captions.ass','-map','0:v:0','-map','0:a?','-map_metadata','-1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',rendered];
    const result = spawnSync(ffmpeg, args, { cwd: temp, stdio: 'inherit', windowsHide: true });
    if (result.error) throw Error(`Could not start FFmpeg: ${result.error.message}`);
    if (result.status !== 0) throw Error(`FFmpeg failed (${result.signal || result.status}); no output created.`);
    if (!fs.existsSync(rendered) || !fs.statSync(rendered).size) throw Error('FFmpeg produced no video.');
    // Same-volume staging: expose the complete file atomically, never replace.
    publish(rendered, output);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  console.log(`Created ${output} with ${cues.length} timed captions.`);
  return 0;
}
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (err) { console.error(`Error: ${err.message}`); process.exitCode = 1; }
}
module.exports = { parseSrt, asAss, main };
