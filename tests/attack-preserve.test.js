'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const animator = require('../animator');

test('preserve ALAC: one second of 44.1 kHz mono 24-bit PCM survives sample for sample', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pcm-'));
  const file = name => path.join(dir, name);
  const exe = process.env.FFMPEG || 'ffmpeg';
  const ff = (...args) => execFileSync(exe, ['-v', 'error', '-n', ...args], { windowsHide: true });
  const audio = file('tone.wav'), output = file('cut.mp4'), image = file('still.png');
  ff('-f', 'lavfi', '-i', 'aevalsrc=0.25*sin(2*PI*443*t):s=44100:d=1', '-c:a', 'pcm_s24le', audio);
  ff('-f', 'lavfi', '-i', 'color=blue:s=32x32', '-frames:v', '1', image);
  const center = { x: 0.5, y: 0.5 };
  const segment = { image, duration: 1, zoom: { from: 1, to: 1 }, pan: { from: center, to: center } };
  const plan = file('plan.json');
  fs.writeFileSync(plan, JSON.stringify({ audio, output, width: 32, height: 32,
    timing: 'preserve', fps: 24, segments: [segment] }), { flag: 'wx' });
  animator.main([plan, '--ffmpeg', exe]);
  // Decode at native rates. Forcing -ar here would hide a changed sample clock.
  const pcm = input => ff('-i', input, '-map', '0:a:0', '-f', 's24le', 'pipe:1');
  const before = pcm(audio), after = pcm(output);
  assert.equal(before.length, 44100 * 3);
  const byte = before.findIndex((b, i) => after[i] !== b);
  assert.ok(before.equals(after), 'Expected 44100 samples, decoded ' + after.length / 3 +
    '; first unequal sample (zero-based): ' + Math.floor(byte / 3));
});
