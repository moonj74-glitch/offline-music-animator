'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const rough = require('../rough-cut');
const exe = process.env.FFMPEG || 'ffmpeg';
const ff = (...args) => execFileSync(exe, ['-v', 'error', '-n', ...args], { timeout: 15000 });
const source = (spec, ...args) => ff('-f', 'lavfi', '-i', spec, ...args);
const gray = file => [...ff('-i', file, '-vf', 'scale=1:1', '-pix_fmt', 'gray',
  '-fps_mode', 'passthrough', '-f', 'rawvideo', '-')];
const pcm = file => ff('-i', file, '-map', '0:a:0', '-f', 's16le', '-');
const center = { x: .5, y: .5 };

function project(t, seconds = 1) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'cut-check-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const at = name => path.join(dir, name);
  const audio = at('tone.wav'), output = at('cut.mp4'), manifest = at('plan.json');
  source('sine=r=48000:d=' + seconds, audio);
  function still(name, color = 'black') {
    source('color=s=32x32:c=' + color, '-frames:v', '1', '-update', '1', at(name));
    return at(name);
  }
  function run(app, args, env = process.env, ffmpeg = exe) {
    const r = spawnSync(process.execPath, [require.resolve('../' + app), ...args, '--ffmpeg', ffmpeg],
      { encoding: 'utf8', timeout: 20000, env });
    assert.ifError(r.error);
    assert.equal(r.signal, null);
    return r;
  }
  function render(media, options = {}, ...runtime) {
    const segment = { duration: 1, zoom: { from: 1, to: 1 }, pan: { from: center, to: center }, ...media };
    fs.writeFileSync(manifest, JSON.stringify({ width: 32, height: 32, fps: 24, audio, output,
      segments: [segment], ...options }));
    return run('animator', [manifest], ...runtime);
  }
  function build(count, fps) {
    const time = n => '0:0' + n;
    const shots = Array.from({ length: count }, (_, i) =>
      ({ shot: i + 1, kind: 'still', start: time(i), end: time(i + 1) }));
    const sections = [{ start: time(0), end: time(count), shots }];
    return rough.build({ shot_list: { sections } }, dir, { width: 32, height: 32, fps, audio, output, manifest });
  }
  return { at, audio, output, still, render, build, run };
}

test('literalStill: only the named PNG may appear', t => {
  const p = project(t);
  const image = p.still('plate%02d.png', 'white');
  p.still('plate01.png', 'black');
  const r = p.render({ image });
  assert.equal(r.status, 0, r.stderr);
  const frames = gray(p.output);
  assert.equal(frames.length, 24);
  assert.ok(frames.every(v => v > 200), 'approved white still rendered as black');
});

test('freezeTail: hold the actual last picture of a fast clip', t => {
  const p = project(t), video = p.at('flash.mp4');
  source('color=black:s=32x32:r=60', '-vf', 'drawbox=color=white:t=fill:enable=eq(n\\,4)',
    '-frames:v', '5', '-c:v', 'libx264', video);
  assert.ok(gray(video).at(-1) > 200);
  const r = p.render({ video, end: 'freeze' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(gray(p.output).at(-1) > 200, 'froze the black frame before the white ending');
});

test('brokenWav: do not replace a missing half-song with silence and publish', t => {
  const p = project(t);
  fs.truncateSync(p.audio, fs.statSync(p.audio).size - 24000 * 2); // header still declares 48000 samples
  const r = p.render({ image: p.still('one.png') });
  if (r.status !== 0) return assert.ok(!fs.existsSync(p.output));
  const sound = pcm(p.output);
  assert.fail(r.stdout + 'Last quarter contains nonzero audio: ' + sound.subarray(72000).some(Boolean));
});

test('partialCaptions: a cut-off faststart input is not a complete captioned film', t => {
  const p = project(t), video = p.at('input.mp4'), lyrics = p.at('line.srt');
  source('color=black:s=160x90:r=24:d=1', '-i', p.audio, '-c:v', 'libx264', '-c:a', 'alac',
    '-movflags', '+faststart', video);
  assert.equal(gray(video).length, 24);
  fs.truncateSync(video, Math.floor(fs.statSync(video).size * .6));
  fs.writeFileSync(lyrics, '1\n00:00:00,750 --> 00:00:01,000\nEnding\n');
  const r = p.run('captions', [video, lyrics, p.output]);
  if (r.status === 0) assert.equal(gray(p.output).length, 24, r.stdout);
  else assert.ok(!fs.existsSync(p.output));
});

test('uncheckedMismatch: absence of Python cannot certify a two-second song on one second of picture', t => {
  const p = project(t, 2);
  const absolute = path.isAbsolute(exe) ? exe : execFileSync(process.platform === 'win32' ? 'where.exe' : 'which',
    [exe], { encoding: 'utf8' }).trim().split(/\r?\n/)[0];
  const r = p.render({ image: p.still('one.png') }, { timing: 'preserve' }, { ...process.env, PATH: '' }, absolute);
  if (r.status !== 0) return assert.ok(!fs.existsSync(p.output));
  const seconds = pcm(p.output).length / 2 / 48000;
  assert.equal(seconds, gray(p.output).length / 24, r.stdout + r.stderr);
  assert.equal(seconds, 2, 'preserve mode cut the song to fit');
});

test('halfSample: accept a 44100 Hz master rounded up at a half-sample boundary', t => {
  const p = project(t), audio = p.at('master.wav');
  source('sine=r=44100:d=1', '-af', 'atrim=end_sample=5513', audio);
  // Three frames = 5512.5 samples. 5513 is the nearest whole sample, ties up.
  const r = p.render({ image: p.still('one.png'), duration: 3 / 24 }, { audio, timing: 'preserve' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(pcm(p.output).length, 5513 * 2);
});

test('skippedHold: a picture reported skipped must not reappear as a hold', t => {
  const p = project(t, 2), first = p.still('S01a.png');
  p.still('S01b.png', 'white');
  const { manifest, report } = p.build(2, 1);
  assert.equal(manifest.segments[1].image, first, report.join('; '));
});

test('nearestHold: the next still one shot away beats a still two shots back', t => {
  const p = project(t, 4);
  p.still('S01.png');
  const nearest = p.still('S04.png', 'white');
  const { manifest, report } = p.build(4, 24);
  assert.equal(manifest.segments[2].image, nearest, report.join('; '));
});
