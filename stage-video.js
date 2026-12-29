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
    // After a cancel the encoder can hold the file a moment longer, so try again for a few seconds.
    try { fs.rmSync(dir, {recursive:true, force:true, maxRetries:10, retryDelay:200}); } catch { console.warn('Check staging folder:', dir); }
  }
}
module.exports = {stageVideo};
