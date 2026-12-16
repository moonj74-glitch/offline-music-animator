#!/usr/bin/env node
'use strict';

// This is an offline, non-destructive hardware probe. It never runs AI models.
const { spawnSync } = require('node:child_process');

function invoke(bin, args, timeout = 15000) {
  return spawnSync(bin, args, { encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 2 * 1024 * 1024 });
}
function check({ test = false, nvidiaSmi = 'nvidia-smi', ffmpeg = 'ffmpeg' } = {}) {
  const info = { apiCalls: 0, gpu: null, encoderListed: false, encodingTest: test ? 'not-run' : 'not-requested' };
  const query = invoke(nvidiaSmi, ['--query-gpu=name,memory.total,memory.free,utilization.gpu,driver_version', '--format=csv,noheader,nounits']);
  if (!query.error && query.status === 0 && query.stdout.trim()) {
    const [name, total, free, utilization, driver] = query.stdout.trim().split(/\r?\n/)[0].split(',').map(s => s.trim());
    if (name && [total, free, utilization].every(s => Number.isFinite(Number(s)))) {
      info.gpu = { name, memoryTotalMiB: Number(total), memoryFreeMiB: Number(free), utilizationPercent: Number(utilization), driver };
    }
  }
  const encoders = invoke(ffmpeg, ['-hide_banner', '-encoders']);
  info.encoderListed = !encoders.error && encoders.status === 0 && /\bh264_nvenc\b/.test(encoders.stdout);
  if (test && info.encoderListed && info.gpu) {
    // Encode one second of synthetic pixels to a null sink; never touches user media.
    const result = invoke(ffmpeg, ['-hide_banner','-loglevel','error','-nostdin','-f','lavfi','-i','testsrc2=size=320x180:rate=12:duration=1','-c:v','h264_nvenc','-f','null','-'], 30000);
    info.encodingTest = result.error || result.status !== 0 ? 'failed' : 'passed';
    if (info.encodingTest === 'failed') info.encodingError = String(result.error?.message || result.stderr || `exit ${result.status}`).trim().slice(0, 1000);
  } else if (test) info.encodingTest = 'unavailable';
  return info;
}
function main(argv) {
  if (argv.length === 1 && ['-h','--help'].includes(argv[0])) {
    console.log('Usage: node gpu-check.js [--test] [--ffmpeg PATH]\n--test encodes one second of synthetic video on NVIDIA GPU. No API, personal files, or video file output.');
    return 0;
  }
  let test = false, ffmpeg = 'ffmpeg', used = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--test' && !test) test = true;
    else if (argv[i] === '--ffmpeg' && !used && i + 1 < argv.length) { ffmpeg = argv[++i]; used = true; }
    else throw Error(`Unknown or incomplete option: ${argv[i]}`);
  }
  const info = check({test,ffmpeg});
  console.log(JSON.stringify(info,null,2));
  return test && info.encodingTest !== 'passed' ? 1 : 0;
}
if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (e) { console.error(`Error: ${e.message}`); process.exitCode = 1; }
}
module.exports = { check, main };
