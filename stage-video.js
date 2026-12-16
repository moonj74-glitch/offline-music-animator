'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Same-volume hard link is an exclusive, single-step handoff. Never fall
// back to an interruptible copy to the destination or a clobbering rename.
async function stageVideo(output, produce) {
  const dir = fs.mkdtempSync(path.join(path.dirname(output), '.animator-TEST-'));
  const part = path.join(dir, 'incomplete.mp4');
  try {
    const result = await produce(part);
    if (!fs.lstatSync(part).isFile() || !fs.statSync(part).size) throw Error('Empty or invalid video');
    const fd = fs.openSync(part,'r+');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.linkSync(part,output);
    return result;
  } finally {
    try { fs.unlinkSync(part); } catch (e) { if (e.code !== 'ENOENT') console.warn('Check staging file:', part); }
    try { fs.rmdirSync(dir); } catch { console.warn('Check staging folder:', dir); }
  }
}
module.exports = {stageVideo};
