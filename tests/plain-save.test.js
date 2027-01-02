'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { publish, workFolder } = require('../animator');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plain-save-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('a folder that is not there is told in plain words', () => {
  assert.throws(() => workFolder(path.join(dir, 'gone', 'cut.mp4'), '.x-'), /The folder for the new file does not exist: .*gone/);
  fs.writeFileSync(path.join(dir, 'file'), 'made up');
  assert.throws(() => workFolder(path.join(dir, 'file', 'cut.mp4'), '.x-'), /The folder for the new file does not exist/);
});

test('a locked folder, a full disk and anything else are told too', (t) => {
  for (const [code, words] of [['EPERM', /Windows does not let this program save in/], ['ENOSPC', /The disk is full/], ['EIO', /could not be saved\. \(EIO/]]) {
    const broken = t.mock.method(fs, 'mkdtempSync', () => { throw Object.assign(Error(code + ': made up'), { code }); });
    assert.throws(() => workFolder(path.join(dir, 'cut.mp4'), '.x-'), words);
    broken.mock.restore();
  }
});

test('a file that came in between is kept', () => {
  const [made, there] = ['made.mp4', 'there.mp4'].map((name) => path.join(dir, name));
  fs.writeFileSync(made, 'new'); fs.writeFileSync(there, 'old');
  assert.throws(() => publish(made, there), /was made in the meantime, and it was kept/);
  assert.equal(fs.readFileSync(there, 'utf8'), 'old');
});
