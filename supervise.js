'use strict';
const path = require('node:path');
const {spawn} = require('node:child_process');

// A dedicated pipe carries the initial grant and subsequent verified readings.
// Node exit (even a forced exit) closes the only writer. Never inherit that
// pipe into the model. When probes block, the independent lease expires.
function supervise({python, cwd, env, lock, log, argv, checkTemperature, timeout, interval=10000}) {
  return new Promise((resolve, reject) => {
    const child = spawn(python, ['-I','-S','-B',path.join(__dirname,'win_job.py'),lock,log,python,...argv],
      {cwd,env,windowsHide:true,stdio:['pipe','pipe','inherit']});
    let reason, force, error, receipt = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data',data=>{receipt+=data;});
    function stop(message) {
      if (reason) return;
      reason = message;
      child.stdin.destroy();
      force = setTimeout(() => child.kill(), 12000);
    }
    const cancel = () => stop('cancelled');
    process.on('SIGINT',cancel);
    process.on('SIGTERM',cancel);
    child.once('error', e => { error = e; });
    // Windows may close stdin just before delivering the receipt on stdout.
    // A broken pipe cannot grant further pulses. Require a positive receipt
    // AND a clean exit, even when shutdown races a pending write.
    child.stdin.on('error', () => child.stdin.destroy());
    const limit = setTimeout(() => stop('time limit reached'),timeout);
    const deadline = performance.now() + timeout;
    function pulse() {
      if (reason || receipt || child.stdin.destroyed) return;
      try {
        checkTemperature();
        if (performance.now() >= deadline) return stop('time limit reached');
        child.stdin.write('+');
      } catch (e) { stop(e.message); }
    }
    const monitor = setInterval(pulse,interval);
    child.once('close',(code,signal) => {
      clearInterval(monitor); clearTimeout(limit); clearTimeout(force);
      process.removeListener('SIGINT',cancel);
      process.removeListener('SIGTERM',cancel);
      if (reason || error || code !== 0 || receipt.trim() !== 'DRAINED' || performance.now() >= deadline) {
        reject(Error('Local job stopped: ' + (reason || error?.message || signal || code || (performance.now()>=deadline?'time limit reached':'missing drain confirmation')) + '. No video delivered.'));
      } else resolve();
    });
    pulse();
  });
}
module.exports = {supervise};
