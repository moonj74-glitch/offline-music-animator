'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const animator = require('../animator');

test('freeze must retain a single 60 fps frame between two 23.976 fps shots at 24 fps', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'freeze-'));
  const file = name => path.join(dir, name);
  const ff = (...args) => execFileSync(process.env.FFMPEG || 'ffmpeg',
    ['-v', 'error', '-n', ...args], { windowsHide: true });
  const dark = file('black.mp4'), light = file('white.mp4');
  ff('-f', 'lavfi', '-i', 'color=black:s=64x32:r=24000/1001', '-frames:v', '1', dark);
  ff('-f', 'lavfi', '-i', 'color=white:s=32x64:r=60', '-frames:v', '1', light);
  const audio = file('tone.wav'), output = file('cut.mp4');
  ff('-f', 'lavfi', '-i', 'sine=r=48000:d=0.125', audio);
  const center = { x: 0.5, y: 0.5 };
  const segments = [dark, light, dark].map(video => ({ video, end: 'freeze', duration: 1 / 24,
    zoom: { from: 1, to: 1 }, pan: { from: center, to: center } }));
  // Inspect the staged result before movie_check rejects the bad frame count.
  const plan = animator.validate({ audio, output, segments, timing: 'preserve',
    width: 32, height: 32, fps: 24 }, file('plan.json'));
  execFileSync(process.env.FFMPEG || 'ffmpeg', animator.command(plan), { windowsHide: true });
  const pixels = ff('-i', output, '-vf', 'scale=1:1', '-pix_fmt', 'gray',
    '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1');
  assert.deepEqual(Array.from(pixels, v => v > 128 ? 'white' : 'black'), ['black', 'white', 'black']);
});
