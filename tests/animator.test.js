'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { validate, command, loadManifest, publish } = require('../animator');

const root = path.resolve(__dirname, '..');
const tempRoot = fs.realpathSync(os.tmpdir());
if (/onedrive/i.test(tempRoot) || /^(?:\\\\|\/\/)/.test(tempRoot)) throw new Error('Tests require a local temporary directory outside OneDrive');
const temp = fs.mkdtempSync(path.join(tempRoot, 'animator-synthetic-test-'));
const ffmpeg = process.env.FFMPEG || 'ffmpeg';
const ffprobe = process.env.FFPROBE || 'ffprobe';
const app = path.join(root, 'animator.js');
function run(bin, args) {
  const p = spawnSync(bin, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
  if (p.error) throw p.error;
  return p;
}
function ok(bin, args) {
  const p = run(bin, args);
  assert.equal(p.status, 0, `${bin}: ${p.stderr}`);
  return p.stdout;
}
function bmp(filename, blue) {
  const width = 64, height = 64, stride = width * 3;
  const b = Buffer.alloc(54 + stride * height);
  b.write('BM'); b.writeUInt32LE(b.length, 2); b.writeUInt32LE(54, 10); b.writeUInt32LE(40, 14);
  b.writeInt32LE(width, 18); b.writeInt32LE(height, 22); b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const p = 54 + y * stride + x * 3;
    b[p] = blue ? 210 : 10; b[p + 1] = Math.floor(x * 3); b[p + 2] = blue ? 10 : 210;
  }
  fs.writeFileSync(path.join(temp, filename), b);
}
function manifest() {
  return { width: 64, height: 64, fps: 10, audio: 'tone.wav', output: 'result.mp4', segments: [
    { image: 'red.bmp', duration: 1, zoom: { from: 1, to: 2 }, pan: { from: { x: 0, y: 0.5 }, to: { x: 1, y: 0.5 } } },
    { image: 'blue.bmp', duration: 1, zoom: { from: 1.5, to: 1 }, pan: { from: { x: 0.5, y: 0.5 }, to: { x: 0.5, y: 0.5 } } }
  ] };
}
const manifestPath = path.join(temp, 'project.json');
test.before(() => {
  bmp('red.bmp', false); bmp('blue.bmp', true);
  ok(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-n', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.5', path.join(temp, 'tone.wav')]);
  ok(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-n', '-f', 'lavfi', '-i', 'testsrc2=size=64x64:rate=10:duration=0.6', '-f', 'lavfi', '-i', 'sine=frequency=1800:duration=0.6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(temp, 'clip.mp4')]);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest()));
});
test.after(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

test('validates frame-aligned timing and constructs independent segments', () => {
  const p = loadManifest(manifestPath);
  assert.equal(p.totalFrames, 20);
  assert.deepEqual(p.segments.map(s => s.frames), [10, 10]);
  assert.match(command(p).join(' '), /concat=n=2/);
});
test('supports optional motion-curve easing per segment', () => {
  const m = manifest();
  const linear = validate(m, manifestPath);
  assert.equal(linear.segments[0].ease, 'linear');
  assert.match(command(linear).join(' '), /min\(in\/9,1\)/);
  m.segments[0].ease = 'smoothstep';
  const smooth = validate(m, manifestPath);
  assert.equal(smooth.segments[0].ease, 'smoothstep');
  assert.match(command(smooth).join(' '), /3\*\(min\(in\/9,1\)\)/);
  m.segments[1].ease = 'ease-out';
  assert.equal(validate(m, manifestPath).segments[1].ease, 'ease-out');
  const bad = manifest(); bad.segments[0].ease = 'bounce';
  assert.throws(() => validate(bad, manifestPath), /ease must be one of/);
});
test('supports optional crossfade transitions between segments', () => {
  const m = manifest();
  m.segments[1].transition = 0.5;
  const p = validate(m, manifestPath);
  assert.equal(p.segments[1].transitionFrames, 5);
  assert.equal(p.outputFrames, 15);
  const args = command(p).join(' ');
  assert.match(args, /xfade=transition=fade:duration=0\.5:offset=0\.5/);
  assert.doesNotMatch(args, /concat=n=2/);
  const bad = manifest();
  bad.segments[0].transition = 0.5;
  assert.throws(() => validate(bad, manifestPath), /needs a previous segment/);
  const long = manifest(); long.segments[1].transition = 1;
  assert.throws(() => validate(long, manifestPath), /shorter than both/);
  const odd = manifest(); odd.segments[1].transition = 0.15;
  assert.throws(() => validate(odd, manifestPath), /whole frame/);
});
test('renders a crossfade between two stills and keeps frame count', () => {
  const m = manifest(); m.output = 'xfade.mp4'; m.segments[1].transition = 0.5;
  const file = path.join(temp, 'xfade.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\(15 frames, 1\.5 seconds\)\nCrossfades overlap the shots, so this is 0\.5 seconds shorter/);
  const info = JSON.parse(ok(ffprobe, ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,nb_read_frames', '-of', 'json', path.join(temp, m.output)]));
  assert.equal(info.streams.find(s => s.codec_type === 'video').nb_read_frames, '15');
});
test('renders a crossfade that follows a plain cut', () => {
  const m = manifest(); m.output = 'cutfade.mp4'; m.segments.push({ ...m.segments[0], transition: 0.5 }, { ...m.segments[1] }, { ...m.segments[0], transition: 0.5 });
  const file = path.join(temp, 'cutfade.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  const info = JSON.parse(ok(ffprobe, ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,nb_read_frames', '-of', 'json', path.join(temp, m.output)]));
  assert.equal(info.streams.find(s => s.codec_type === 'video').nb_read_frames, '40');
});
test('center-crops wide footage without squashing a square', () => {
  const image = path.join(temp, 'aspect-source.bmp');
  ok(ffmpeg, ['-hide_banner','-loglevel','error','-n','-f','lavfi','-i','color=black:s=320x180,drawbox=x=110:y=40:w=100:h=100:color=white:t=fill','-frames:v','1',image]);
  const m = {width:180,height:180,fps:10,audio:'tone.wav',output:'aspect-output.mp4',segments:[{image:'aspect-source.bmp',duration:0.5,zoom:{from:1,to:1},pan:{from:{x:0.5,y:0.5},to:{x:0.5,y:0.5}}}]};
  const project = path.join(temp,'aspect.json'); fs.writeFileSync(project,JSON.stringify(m));
  const rendered = run(process.execPath,[app,project,'--ffmpeg',ffmpeg]);
  assert.equal(rendered.status,0,rendered.stderr);
  const frame=spawnSync(ffmpeg,['-hide_banner','-loglevel','error','-i',path.join(temp,m.output),'-frames:v','1','-f','rawvideo','-pix_fmt','gray','pipe:1'],{windowsHide:true,maxBuffer:1024*1024});
  assert.equal(frame.status,0,String(frame.stderr));
  let minX=180,maxX=-1,minY=180,maxY=-1;
  for(let y=0;y<180;y++) for(let x=0;x<180;x++) if(frame.stdout[y*180+x]>220){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
  const w=maxX-minX+1,h=maxY-minY+1;
  assert.ok(w>=95&&w<=105&&h>=95&&h<=105,`white square became ${w}x${h}`);
});
test('refuses output through a junction outside the approved user folder', t => {
  if (process.platform !== 'win32') { t.skip('Windows path rule'); return; }
  const alias=path.join(temp,'outside-alias');
  fs.symlinkSync('C:\\Windows',alias,'junction');
  try {
    const m=manifest();m.output=path.join(alias,'must-not-create.mp4');
    assert.throws(()=>validate(m,manifestPath),/inside C:/);
  } finally { fs.unlinkSync(alias); }
});
test('selects CPU by default and accepts only explicit supported encoders', () => {
  const m = manifest();
  const codec = args => args[args.indexOf('-c:v') + 1];
  const cpu = validate(m, manifestPath);
  assert.equal(cpu.encoder, 'libx264');
  assert.equal(codec(command(cpu)), 'libx264');
  m.encoder = 'libx264';
  assert.equal(codec(command(validate(m, manifestPath))), 'libx264');
  m.encoder = 'h264_nvenc';
  const gpu = validate(m, manifestPath);
  assert.equal(gpu.encoder, 'h264_nvenc');
  assert.equal(codec(command(gpu)), 'h264_nvenc');
  assert.ok(command(gpu).includes('-n'));
  assert.equal(codec(command({ ...cpu, encoder: undefined })), 'libx264');
  for (const invalid of ['nvenc', 'H264_NVENC', '', null, false, 1, {}]) {
    m.encoder = invalid;
    assert.throws(() => validate(m, manifestPath), /encoder must be libx264 or h264_nvenc/);
  }
});
test('reports NVENC in dry runs and does not render', () => {
  const m = manifest(); m.encoder = 'h264_nvenc'; m.output = 'gpu-dry.mp4';
  const file = path.join(temp, 'gpu-dry.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--dry-run', '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  const args = JSON.parse(result.stdout).args;
  assert.equal(args[args.indexOf('-c:v') + 1], 'h264_nvenc');
  assert.equal(fs.existsSync(path.join(temp, m.output)), false);
});
test('NVENC failure never retries or publishes a partial output', () => {
  const m = manifest(); m.encoder = 'h264_nvenc'; m.output = 'gpu-failure.mp4';
  const file = path.join(temp, 'gpu-failure.json'); fs.writeFileSync(file, JSON.stringify(m));
  const script = `
    const cp = require('node:child_process');
    cp.spawnSync = (bin, args) => {
      console.log(JSON.stringify(args));
      require('node:fs').writeFileSync(args.at(-1), 'partial');
      return { status: 1 };
    };
    try { require(process.argv[1]).main([process.argv[2]]); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  `;
  const result = run(process.execPath, ['-e', script, app, file]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /h264_nvenc encoding failed or is unavailable/);
  const invocations = result.stdout.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert.equal(invocations.length, 1);
  const args = invocations[0];
  assert.equal(args[args.indexOf('-c:v') + 1], 'h264_nvenc');
  assert.equal(fs.existsSync(path.join(temp, m.output)), false);
  assert.equal(fs.existsSync(path.dirname(args.at(-1))), false);
});
let nvencProbe;
function probeNvenc() {
  return nvencProbe ||= run(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-f', 'lavfi', '-i', 'color=black:s=320x180:r=10', '-frames:v', '1', '-c:v', 'h264_nvenc', '-f', 'null', '-']);
}
test('reports a real unavailable NVENC encoder without publishing output', t => {
  if (probeNvenc().status === 0) { t.skip('NVENC is available on this system'); return; }
  const m = manifest(); m.encoder = 'h264_nvenc'; m.output = 'gpu-unavailable.mp4';
  const file = path.join(temp, 'gpu-unavailable.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--ffmpeg', ffmpeg]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /h264_nvenc encoding failed or is unavailable/);
  assert.equal(fs.existsSync(path.join(temp, m.output)), false);
  assert.equal(fs.readdirSync(temp).some(name => name.startsWith('.animator-')), false);
});
test('renders synthetic media with NVENC when the encoder is usable', t => {
  const probe = probeNvenc();
  if (probe.status !== 0) { t.skip('FFmpeg cannot initialize h264_nvenc on this system'); return; }
  const m = manifest(); m.width = 320; m.height = 180; m.encoder = 'h264_nvenc'; m.output = 'gpu-render.mp4';
  const file = path.join(temp, 'gpu-render.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  const output = path.join(temp, m.output);
  const streams = JSON.parse(ok(ffprobe, ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_name,codec_type,width,height,nb_read_frames,duration', '-of', 'json', output])).streams;
  const video = streams.find(s => s.codec_type === 'video');
  assert.equal(video.codec_name, 'h264');
  assert.equal(video.width, 320); assert.equal(video.height, 180); assert.equal(video.nb_read_frames, '20');
  assert.ok(Math.abs(Number(streams.find(s => s.codec_type === 'audio').duration) - 2) < 0.08);
});
test('rejects malformed, ambiguous, and unsafe manifests', () => {
  const variants = [
    [m => { m.width = 63; }, /even/],
    [m => { m.fps = 0; }, /fps/],
    [m => { m.segments[0].duration = 1.05; }, /whole frame/],
    [m => { m.segments[0].zoom.to = 4; }, /zoom/],
    [m => { m.segments[0].pan.from.x = -1; }, /pan/],
    [m => { m.segments[0].surprise = 1; }, /Unknown field/],
    [m => { m.segments[0].image = 'missing.png'; }, /image/],
    [m => { m.audio = 'https://example.com/a.mp3'; }, /URL|protocol/],
    [m => { m.audio = '\\\\server\\share\\audio.wav'; }, /network/],
    [m => { m.output = 'OneDrive/output.mp4'; }, /OneDrive/],
    [m => { m.output = 'OneDrive - Personal/output.mp4'; }, /OneDrive/],
    [m => { m.output = 'result.mkv'; }, /extension/],
    [m => { m.segments = []; }, /segments/]
  ];
  for (const [mutate, expected] of variants) { const m = manifest(); mutate(m); assert.throws(() => validate(m, manifestPath), expected); }
});
test('validates video source, explicit end behavior, timing and zoom', () => {
  const m = manifest();
  m.segments[0] = { video: 'clip.mp4', duration: 1.2, end: 'loop', zoom: { from: 1, to: 2 }, pan: { from: { x: 0, y: 0 }, to: { x: 1, y: 1 } } };
  const plan = validate(m, manifestPath);
  assert.equal(plan.segments[0].frames, 12);
  assert.equal(plan.segments[0].video, fs.realpathSync(path.join(temp, 'clip.mp4')));
  assert.ok(command(plan).includes('-stream_loop'));
  const variants = [
    [s => { s.image = 'red.bmp'; }, /exactly one/],
    [s => { delete s.video; }, /exactly one/],
    [s => { delete s.end; }, /end/],
    [s => { s.end = 'stop'; }, /end/],
    [s => { s.duration = 1.25; }, /whole frame/],
    [s => { s.zoom.to = 4; }, /zoom/],
    [s => { s.video = 'https://example.com/clip.mp4'; }, /URL|protocol/],
    [s => { s.video = '\\\\server\\share\\clip.mp4'; }, /network/],
    [s => { s.video = 'red.bmp'; }, /extension/],
    [s => { s.video = 'missing.mp4'; }, /video/]
  ];
  for (const [mutate, expected] of variants) {
    const copy = structuredClone(m); mutate(copy.segments[0]);
    assert.throws(() => validate(copy, manifestPath), expected);
  }
  const image = manifest(); image.segments[0].end = 'freeze';
  assert.throws(() => validate(image, manifestPath), /only supported for video/);
});
test('renders mixed images and videos with explicit looping and freezing', () => {
  const original = ['red.bmp', 'blue.bmp', 'clip.mp4', 'tone.wav'].map(f => fs.readFileSync(path.join(temp, f)));
  const m = manifest(); m.output = 'mixed.mp4';
  const fixed = { from: 1, to: 1 };
  const center = { from: { x: 0.5, y: 0.5 }, to: { x: 0.5, y: 0.5 } };
  m.segments = [m.segments[0],
    { video: 'clip.mp4', duration: 1.2, end: 'loop', zoom: fixed, pan: center },
    { video: 'clip.mp4', duration: 1.2, end: 'freeze', zoom: fixed, pan: center },
    m.segments[1]];
  const file = path.join(temp, 'mixed.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  const output = path.join(temp, m.output);
  const streams = JSON.parse(ok(ffprobe, ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,nb_read_frames,duration', '-of', 'json', output])).streams;
  assert.equal(streams.find(s => s.codec_type === 'video').nb_read_frames, '44');
  assert.ok(Math.abs(Number(streams.find(s => s.codec_type === 'audio').duration) - 4.4) < 0.08);
  function frame(index) {
    const p = spawnSync(ffmpeg, ['-v', 'error', '-i', output, '-vf', `select=eq(n\\,${index})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { windowsHide: true, maxBuffer: 1024 * 1024 });
    assert.equal(p.status, 0, p.stderr.toString()); return p.stdout;
  }
  function difference(a, b) { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return sum / a.length; }
  const first = frame(0), loopFirst = frame(10), loopSecond = frame(16), frozen = frame(28), frozenLater = frame(33), last = frame(34);
  assert.ok(first[0] > first[2]); assert.ok(last[2] > last[0]);
  assert.ok(difference(loopFirst, loopSecond) < 5, 'clip repeats at its six-frame boundary');
  assert.ok(difference(frame(22), frozen) > 2, 'clip moves before freezing');
  assert.ok(difference(frozen, frozenLater) < 2, 'last source frame is held');
  const decoded = spawnSync(ffmpeg, ['-v', 'error', '-i', output, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { windowsHide: true, maxBuffer: 1024 * 1024 });
  assert.equal(decoded.status, 0, decoded.stderr.toString());
  let peak = 0;
  for (let i = 8000 * 2; i < 4 * 8000 * 2 && i + 1 < decoded.stdout.length; i += 2) peak = Math.max(peak, Math.abs(decoded.stdout.readInt16LE(i)));
  assert.ok(peak < 10, 'clip audio is excluded and the short soundtrack is padded');
  ['red.bmp', 'blue.bmp', 'clip.mp4', 'tone.wav'].forEach((f, i) => assert.deepEqual(fs.readFileSync(path.join(temp, f)), original[i]));
});
test('applies zoom and pan to video without changing segment timing', () => {
  const m = manifest(); m.output = 'video-motion.mp4';
  const center = { from: { x: 0.5, y: 0.5 }, to: { x: 0.5, y: 0.5 } };
  m.segments = [
    { video: 'clip.mp4', duration: 1.2, end: 'freeze', zoom: { from: 1, to: 1 }, pan: center },
    { video: 'clip.mp4', duration: 1.2, end: 'freeze', zoom: { from: 1, to: 2 }, pan: { from: { x: 0, y: 0 }, to: { x: 1, y: 1 } } }
  ];
  const file = path.join(temp, 'video-motion.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  const output = path.join(temp, m.output);
  const info = JSON.parse(ok(ffprobe, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'json', output]));
  assert.equal(info.streams[0].nb_read_frames, '24');
  function frame(index) {
    const p = spawnSync(ffmpeg, ['-v', 'error', '-i', output, '-vf', `select=eq(n\\,${index})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { windowsHide: true, maxBuffer: 1024 * 1024 });
    assert.equal(p.status, 0, p.stderr.toString()); return p.stdout;
  }
  const plain = frame(11), zoomed = frame(23);
  let difference = 0;
  for (let i = 0; i < plain.length; i++) difference += Math.abs(plain[i] - zoomed[i]);
  assert.ok(difference / plain.length > 10, 'zoom and pan change the same frozen source frame');
});
test('refuses an existing video input as output and does not publish invalid video', () => {
  const clip = path.join(temp, 'clip.mp4'); const original = fs.readFileSync(clip);
  const m = manifest();
  m.segments[0] = { video: 'clip.mp4', duration: 1, end: 'freeze', zoom: { from: 1, to: 1 }, pan: { from: { x: 0.5, y: 0.5 }, to: { x: 0.5, y: 0.5 } } };
  m.output = 'clip.mp4';
  assert.throws(() => validate(m, manifestPath), /already exists/);
  assert.deepEqual(fs.readFileSync(clip), original);
  fs.writeFileSync(path.join(temp, 'invalid.mp4'), 'not a video');
  m.segments[0].video = 'invalid.mp4'; m.output = 'invalid-result.mp4';
  const file = path.join(temp, 'invalid.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--ffmpeg', ffmpeg]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /FFmpeg failed/);
  assert.equal(fs.existsSync(path.join(temp, m.output)), false);
  assert.equal(fs.readFileSync(path.join(temp, 'invalid.mp4'), 'utf8'), 'not a video');
});
test('dry run reports exact argument array without rendering', () => {
  const result = run(process.execPath, [app, manifestPath, '--dry-run', '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.totalFrames, 20);
  assert.equal(report.durationSeconds, 2);
  assert.ok(report.args.includes('-n'));
  assert.equal(fs.existsSync(path.join(temp, 'result.mp4')), false);
});
test('renders motion, ordered images, video timing, and padded audio', () => {
  const inputs = ['red.bmp', 'blue.bmp', 'tone.wav'].map(f => fs.readFileSync(path.join(temp, f)));
  const result = run(process.execPath, [app, manifestPath, '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  const output = path.join(temp, 'result.mp4');
  const info = JSON.parse(ok(ffprobe, ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,width,height,nb_read_frames,duration', '-of', 'json', output]));
  const video = info.streams.find(s => s.codec_type === 'video');
  const audio = info.streams.find(s => s.codec_type === 'audio');
  assert.equal(video.width, 64); assert.equal(video.height, 64); assert.equal(video.nb_read_frames, '20');
  assert.ok(Math.abs(Number(video.duration) - 2) < 0.02);
  assert.ok(Math.abs(Number(audio.duration) - 2) < 0.08);
  function frame(index) {
    const p = spawnSync(ffmpeg, ['-v', 'error', '-i', output, '-vf', `select=eq(n\\,${index})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { windowsHide: true, maxBuffer: 1024 * 1024 });
    assert.equal(p.status, 0, p.stderr.toString());
    return p.stdout;
  }
  const first = frame(0), moved = frame(9), second = frame(10);
  assert.equal(first.length, 64 * 64 * 3);
  assert.ok(first[0] > first[2], 'first segment is red');
  assert.ok(second[2] > second[0], 'second segment is blue');
  assert.notDeepEqual(first, moved, 'image visibly changes during zoom/pan');
  ['red.bmp', 'blue.bmp', 'tone.wav'].forEach((f, i) => assert.deepEqual(fs.readFileSync(path.join(temp, f)), inputs[i]));
  const decoded = spawnSync(ffmpeg, ['-v', 'error', '-i', output, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { windowsHide: true, maxBuffer: 1024 * 1024 });
  assert.equal(decoded.status, 0, decoded.stderr.toString());
  const samples = decoded.stdout;
  function peak(start, end) {
    let max = 0;
    for (let i = Math.floor(start * 8000) * 2; i < Math.min(samples.length, Math.floor(end * 8000) * 2); i += 2) max = Math.max(max, Math.abs(samples.readInt16LE(i)));
    return max;
  }
  assert.ok(peak(0.1, 0.4) > 1000, 'original tone is audible');
  assert.ok(peak(1, 1.8) < 10, 'short audio is padded with silence');
});
test('trims audio longer than the picture timeline', () => {
  ok(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-n', '-f', 'lavfi', '-i', 'sine=frequency=220:duration=3', path.join(temp, 'long.wav')]);
  const m = manifest(); m.audio = 'long.wav'; m.output = 'trimmed.mp4'; m.segments = [m.segments[0]];
  const file = path.join(temp, 'trim.json'); fs.writeFileSync(file, JSON.stringify(m));
  const result = run(process.execPath, [app, file, '--ffmpeg', ffmpeg]);
  assert.equal(result.status, 0, result.stderr);
  const streams = JSON.parse(ok(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', path.join(temp, m.output)])).streams;
  assert.ok(Math.abs(Number(streams.find(s => s.codec_type === 'audio').duration) - 1) < 0.08);
});
test('never overwrites an existing output, including after validation', () => {
  const output = path.join(temp, 'result.mp4');
  const original = fs.readFileSync(output);
  assert.throws(() => loadManifest(manifestPath), /already exists/);
  const other = manifest(); other.output = 'race.mp4';
  const plan = validate(other, manifestPath);
  fs.writeFileSync(plan.output, 'keep me');
  assert.throws(() => publish(output, plan.output), /EEXIST|exist/i);
  assert.equal(fs.readFileSync(plan.output, 'utf8'), 'keep me');
  assert.deepEqual(fs.readFileSync(output), original);
  const attempt = run(process.execPath, [app, manifestPath, '--ffmpeg', ffmpeg]);
  assert.notEqual(attempt.status, 0);
  assert.deepEqual(fs.readFileSync(output), original);
});
test('surfaces FFmpeg startup failures without creating output', () => {
  const m = manifest(); m.output = 'failure.mp4';
  const file = path.join(temp, 'failure.json'); fs.writeFileSync(file, JSON.stringify(m));
  const p = run(process.execPath, [app, file, '--ffmpeg', path.join(temp, 'nonexistent-ffmpeg')]);
  assert.notEqual(p.status, 0); assert.match(p.stderr, /Could not start FFmpeg/);
  assert.equal(fs.existsSync(path.join(temp, 'failure.mp4')), false);
});
