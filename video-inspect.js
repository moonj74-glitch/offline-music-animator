'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MAX_SECONDS = 120;
const MAX_BYTES = 10 * 1024 ** 3;
const TIMEOUT_MS = 60000;
const MAX_OUTPUT = 1024 * 1024;
const FORMATS = 'mov,matroska,webm,avi';
const EXTENSIONS = new Set(['.mp4', '.m4v', '.mov', '.mkv', '.webm', '.avi']);
const usage = 'Usage: node video-inspect.js --video <local video> --report <new .json file> [--start seconds] [--run]';
const BIN = 'C:\\Users\\jason\\scoop\\apps\\ffmpeg-shared\\current\\bin';

function parse(args) {
  const result = { run: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--run' && !result.run) result.run = true;
    else if ((arg === '--video' || arg === '--report' || arg === '--start') && !Object.hasOwn(result, arg.slice(2)) && i + 1 < args.length && !args[i + 1].startsWith('--')) result[arg.slice(2)] = args[++i];
    else throw new Error(usage);
  }
  if (!result.video || !result.report) throw new Error(usage);
  if (result.start !== undefined && (!Number.isFinite(Number(result.start)) || Number(result.start) < 0)) throw new Error('Start must be a nonnegative number of seconds.');
  return result;
}

function checkSpelling(value) {
  if (typeof value !== 'string' || !value || /[\x00-\x1f]/.test(value) || /^(?:[a-z][a-z0-9+.-]*:)(?![\\/])/i.test(value) || /^[a-z][a-z0-9+.-]*:\/\//i.test(value) || /^(?:\\\\|\/\/)/.test(value)) throw new Error('Only local filesystem paths are allowed; URLs and UNC paths are rejected.');
  // Colons are allowed only in a Windows drive prefix (never alternate data streams).
  if (value.replace(/^[a-z]:/i, '').includes(':')) throw new Error('Invalid local path.');
  if (value.split(/[\\/]+/).some(part => /onedrive/i.test(part))) throw new Error('OneDrive paths are prohibited.');
  if (process.platform === 'win32' && value.split(/[\\/]+/).some(part => part && part !== '.' && part !== '..' && (/[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))) throw new Error('Invalid Windows path component.');
}
function checkResolved(value) {
  checkSpelling(value);
  if (!path.isAbsolute(value)) throw new Error('Resolved path must be absolute.');
  if (process.platform === 'win32') {
    const root = fs.realpathSync.native('C:\\Users\\jason');
    checkSpelling(root);
    const rel = path.relative(root.toLowerCase(), value.toLowerCase());
    if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) throw new Error('Path must resolve inside C:\\Users\\jason.');
  }
}
function validate(video, report) {
  checkSpelling(video); checkSpelling(report);
  const videoPath = fs.realpathSync.native(path.resolve(video));
  checkResolved(videoPath);
  if (!EXTENSIONS.has(path.extname(videoPath).toLowerCase())) throw new Error('Unsupported video extension.');
  const stat = fs.statSync(videoPath);
  if (!stat.isFile() || stat.size === 0 || stat.size > MAX_BYTES) throw new Error('Video must be a nonempty regular file no larger than 10 GiB.');
  const output = path.resolve(report);
  if (path.extname(output).toLowerCase() !== '.json') throw new Error('Report must have a .json extension.');
  const parent = fs.realpathSync.native(path.dirname(output));
  checkResolved(parent);
  if (!fs.statSync(parent).isDirectory()) throw new Error('Report parent must be a directory.');
  const outputPath = path.join(parent, path.basename(output));
  checkResolved(outputPath);
  try { fs.lstatSync(outputPath); throw new Error('Report already exists.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  return { videoPath, outputPath, size: stat.size };
}
function runProcess(command, args) {
  // Do not pass API keys, FFREPORT, protocol settings, or other inherited variables.
  const env = { PATH: BIN };
  if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
  const result = spawnSync(command, args, { shell: false, windowsHide: true, timeout: TIMEOUT_MS, maxBuffer: MAX_OUTPUT, encoding: 'utf8', env });
  if (result.error) throw new Error(`${command} failed or exceeded its time/output limit: ${result.error.code || 'process error'}`);
  if (result.status !== 0) throw new Error(`${command} failed (exit ${result.status}); input may be unsupported or corrupt.`);
  return result;
}
function timecode(seconds) {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}
function inspect(selected, start = 0) {
  const common = ['-protocol_whitelist', 'file', '-format_whitelist', FORMATS, '-probesize', '5000000', '-analyzeduration', '5000000'];
  const probed = runProcess(path.join(BIN, 'ffprobe.exe'), ['-v', 'error', ...common, '-show_entries', 'format=duration,format_name:stream=index,codec_type,codec_name,width,height,avg_frame_rate', '-of', 'json', selected.videoPath]);
  let data;
  try { data = JSON.parse(probed.stdout); } catch { throw new Error('ffprobe returned invalid metadata.'); }
  const video = (data.streams || []).find(s => s.codec_type === 'video');
  const duration = Number(data.format && data.format.duration);
  if (!video || !Number.isFinite(duration) || duration <= 0 || !Number.isInteger(video.width) || !Number.isInteger(video.height) || video.width <= 0 || video.height <= 0 || video.width > 7680 || video.height > 4320) throw new Error('A video stream with known duration and dimensions up to 7680x4320 is required.');
  if (start >= duration) throw new Error('Start must be within the video.');
  const scanEnd = Math.min(duration, start + MAX_SECONDS), scanDuration = scanEnd - start;
  const scan = runProcess(path.join(BIN, 'ffmpeg.exe'), ['-nostdin', '-hide_banner', '-loglevel', 'info', '-threads', '1', '-filter_threads', '1', ...common, '-ss', String(start), '-t', String(scanDuration), '-i', selected.videoPath, '-map', '0:v:0', '-an', '-sn', '-dn', '-vf', 'fps=2,scale=320:-2,select=gt(scene\\,0.30),showinfo', '-frames:v', '240', '-f', 'null', '-']);
  const cuts = [];
  for (const line of scan.stderr.split(/\r?\n/)) {
    if (!line.includes('showinfo') || !/\bn:\s*\d+/.test(line)) continue;
    const match = /\bpts_time:\s*([0-9]+(?:\.[0-9]+)?)/.exec(line);
    if (match) { const n = Number(match[1]) + start; if (n > start && n < scanEnd && (cuts.length === 0 || n > cuts[cuts.length - 1])) cuts.push(n); }
  }
  const boundaries = [start, ...cuts, scanEnd];
  const segments = boundaries.slice(0, -1).map((start, i) => ({ start_seconds: start, start: timecode(start), end_seconds: boundaries[i + 1], end: timecode(boundaries[i + 1]), duration_seconds: Number((boundaries[i + 1] - start).toFixed(3)) }));
  return {
    schema_version: 1,
    source: { path: selected.videoPath, size_bytes: selected.size, format: data.format.format_name, duration_seconds: duration, duration: timecode(duration), video: { codec: video.codec_name, width: video.width, height: video.height, average_frame_rate: video.avg_frame_rate }, audio_present: (data.streams || []).some(s => s.codec_type === 'audio') },
    scan: { start_seconds: start, end_seconds: scanEnd, end: timecode(scanEnd), truncated: start > 0 || scanEnd < duration, sample_fps: 2, scene_threshold: 0.30, method: 'FFmpeg scene-change heuristic at 320 pixels wide; approximate, review visually.', cuts: cuts.map(n => ({ seconds: n, timecode: timecode(n) })), segments },
    reuse_note: 'Review these approximate segments for footage you can reuse or trim before generating new shots; cuts are not quality, content, beat, or rights assessments.'
  };
}
function execute(options) {
  const selected = validate(options.video, options.report);
  if (!options.run) return { mode: 'preview', video: selected.videoPath, report: selected.outputPath, start_seconds:Number(options.start || 0), work: 'No video decoding or report creation. Add --run to inspect up to 120 seconds locally.' };
  const report = inspect(selected, Number(options.start || 0));
  // Exclusive creation prevents replacement, including when another process wins a race.
  fs.writeFileSync(selected.outputPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  return { mode: 'complete', report: selected.outputPath, scan_start_seconds: report.scan.start_seconds, scan_end_seconds: report.scan.end_seconds, scanned_seconds: report.scan.end_seconds - report.scan.start_seconds, cuts: report.scan.cuts.length, truncated: report.scan.truncated };
}
if (require.main === module) {
  try { if (process.argv.length === 3 && ['--help','-h'].includes(process.argv[2])) console.log(usage); else console.log(JSON.stringify(execute(parse(process.argv.slice(2))), null, 2)); }
  catch (error) { console.error(`video-inspect: ${error.message}`); process.exitCode = 1; }
}
module.exports = { parse, validate, execute, timecode };


