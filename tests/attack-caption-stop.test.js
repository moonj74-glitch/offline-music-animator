'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');

test('interrupted caption publication must not leave a truncated final MP4', async () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'caption-stop-'));
  const file = name => path.join(dir, name);
  const input = file('input.mp4'), lyrics = file('words.srt'), output = file('final.mp4');
  const exe = process.env.FFMPEG || 'ffmpeg';
  // Low frame rate keeps rendering cheap; incompressible audio gives the
  // observer time to catch a real copy without replacing any app functions.
  execFileSync(exe, ['-v', 'error', '-n', '-f', 'lavfi', '-i', 'color=black:s=320x180:r=1:d=60',
    '-f', 'lavfi', '-i', 'anoisesrc=seed=17:r=96000:d=60', '-c:v', 'libx264', '-c:a', 'alac', input]);
  fs.writeFileSync(lyrics, '1\n00:00:00,000 --> 00:00:01,000\nCafé, corazón\n', { flag: 'wx' });
  const child = spawn(process.execPath, [require.resolve('../captions'), input, lyrics,
    output, '--ffmpeg', exe], { windowsHide: true, stdio: 'inherit', timeout: 30000 });
  const done = once(child, 'exit');
  const minimum = fs.statSync(input).size / 2;
  let stopped = false;
  const watcher = fs.watch(dir, (_, name) => {
    if (name !== 'final.mp4' || stopped) return;
    const stat = fs.statSync(output, { throwIfNoEntry: false });
    if (stat && stat.size < minimum) stopped = child.kill('SIGKILL');
  });
  try {
    const [code] = await done;
    if (!stopped) assert.equal(code, 0);
    if (fs.existsSync(output)) {
      const size = fs.statSync(output).size;
      assert.ok(size >= minimum, 'Final name survived with only ' + size + ' bytes; input ' +
        fs.statSync(input).size + ' bytes including the stream-copied soundtrack');
      execFileSync(exe, ['-v', 'error', '-xerror', '-i', output, '-f', 'null', '-']);
    } else assert.ok(stopped);
  } finally { watcher.close(); }
});
