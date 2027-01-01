'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { build } = require('../rough-cut');

test('one frame cannot silently stand in for a reported two-image sequence', () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'sequence-'));
  const file = name => path.join(dir, name);
  const make = (source, name) => execFileSync(process.env.FFMPEG || 'ffmpeg',
    ['-v', 'error', '-n', '-f', 'lavfi', '-i', source, '-t', '1', file(name)], { windowsHide: true });
  make('color=red:s=32x32:r=1', 'S01a.png');
  make('color=blue:s=32x32:r=1', 'S01b.png');
  make('sine=frequency=440', 'tone.wav');
  const span = { start: '0:00', end: '0:01' };
  const section = { ...span, shots: [{ ...span, shot: 1, kind: 'still' }] };
  const { manifest, report } = build({ shot_list: { sections: [section] } }, dir, {
    width: 32, height: 32, fps: 1, audio: file('tone.wav'),
    output: file('cut.mp4'), manifest: file('plan.json')
  });
  const used = manifest.segments.map(s => path.basename(s.image));
  if (!used.includes('S01b.png')) {
    assert.match(report.join('\n'), /skip|omit|drop|too short|not enough|insufficient/i,
      'Only ' + used.join(', ') + ' scheduled; report: ' + report.join('; '));
  }
});
