'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {supervise} = require('../supervise');
const {stageVideo} = require('../stage-video');
const {safeEnv} = require('../gpu-face');
const python = 'C:\\Users\\jason\\api-programs\\gpu-animation-lab\\python\\cpython-3.10-windows-x86_64-none\\python.exe';
const options = {skip: process.platform!=='win32' || !fs.existsSync(python)};
function temp(t) {
  const dir=fs.mkdtempSync('C:\\Users\\jason\\.animator-synthetic-');
  t.after(()=>{assert.equal(path.dirname(dir),'C:\\Users\\jason'); fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});});
  return dir;
}
function config(cwd,code,name='log') {
  return {python,cwd,env:safeEnv(),lock:path.join(cwd,'test.lock'),log:path.join(cwd,name),
    argv:['-I','-S','-B','-c',code],checkTemperature(){},timeout:8000,interval:100};
}
const tree = "import os,sys,subprocess,time\nchild = \"\"\"import os,sys,subprocess,time\np=subprocess.Popen([sys.executable,'-I','-S','-c','import time;time.sleep(20)'])\nwith open('pids','w') as f: print(*sys.argv[1:],os.getpid(),p.pid,file=f)\nos.rename('pids','ready')\ntime.sleep(20)\"\"\"\np=subprocess.Popen([sys.executable,'-I','-S','-c',child,str(os.getppid()),str(os.getpid())])\ntime.sleep(ROOT_SLEEP)";
const alive = pid=>{try {process.kill(pid,0);return true;} catch(e){if(e.code!=='ESRCH')throw e;return false;}};
async function until(predicate) {
  for(let i=0; i<400;i++){if(predicate())return;await delay(30);}
  assert.fail('Timed out waiting for '+predicate);
}
test('job logs normally, releases lock and respects an existing legacy lock',options,async t=>{
  const d=temp(t), c=config(d,'print(123)');
  await supervise(c);
  assert.equal(fs.readFileSync(c.log,'utf8').trim(),'123');
  assert.equal(fs.existsSync(c.lock),false);
  fs.writeFileSync(c.lock,'old');
  await assert.rejects(supervise(config(d,'pass','blocked')));
  assert.equal(fs.readFileSync(c.lock,'utf8'),'old');
  assert.ok(!fs.existsSync(path.join(d,'blocked')));
});
for(const mode of ['wrapper','supervisor','temperature','timeout','orphan','stalled']) {
  test('synthetic process tree drains after '+mode,options,async t=>{
    const d=temp(t);
    const code=tree.replace('ROOT_SLEEP',mode==='orphan'?'0.4':'40');
    const c=config(d,code);
    const ready=path.join(d,'ready');
    let done, wrapper, hot=false; // hot: the alarm waits until every process was seen alive
    if(mode==='wrapper'||mode==='supervisor'){
      wrapper=spawn(process.execPath,['-e',
        "require('./supervise').supervise({...JSON.parse(process.argv[1]),env:require('./gpu-face').safeEnv(),checkTemperature(){}}).catch(()=>process.exitCode=1)",
        JSON.stringify({...c,env:undefined})],{cwd:path.dirname(__dirname),windowsHide:true,stdio:['ignore','ignore','inherit']});
      done=new Promise(resolve=>wrapper.once('exit',resolve));
      t.after(()=>{if(wrapper.exitCode===null && !wrapper.signalCode) wrapper.kill();});
    }else{
      // Budget for all three synthetic processes to start on a busy PC.
      // The test still requires every PID alive before the timeout and dead after.
      if(mode==='timeout')c.timeout=8000;
      if(mode==='stalled'){ c.interval=30000; c.timeout=25000; }
      if(mode==='temperature')c.checkTemperature=()=>{if(hot)throw Error('synthetic thermal stop');};
      done=assert.rejects(supervise(c),mode==='temperature'?/thermal stop/:mode==='timeout'?/time limit/:mode==='stalled'?/stopped: 1/:/stopped/);
    }
    await until(()=>fs.existsSync(ready));
    const [owner,root,child,grandchild]=fs.readFileSync(ready,'utf8').trim().split(' ').map(Number);
    assert.ok([owner,root,child,grandchild].every(pid=>Number.isInteger(pid)&&pid>1&&alive(pid)));
    hot=true;
    if(mode==='wrapper'){
      await assert.rejects(supervise(config(d,'pass','collision')));
      wrapper.kill();
    }
    if(mode==='supervisor') process.kill(owner);
    const result=await done;
    if(wrapper)assert.notEqual(result,0);
    await until(()=>![owner,root,child,grandchild].some(alive) && !fs.existsSync(c.lock));
    await supervise(config(d,'pass','retry'));
  });
}
test('an interrupted producer or competing writer never exposes a partial destination',async t=>{
  const out=path.join(temp(t),'output.mp4');
  await assert.rejects(stageVideo(out,p=>{fs.writeFileSync(p,'incomplete');throw Error('stop');}));
  assert.equal(fs.existsSync(out),false);
  await assert.rejects(stageVideo(out,p=>{fs.writeFileSync(p,'ours');fs.writeFileSync(out,'prior');}));
  assert.equal(fs.readFileSync(out,'utf8'),'prior');
});
