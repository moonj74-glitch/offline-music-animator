'use strict';
// A cancel request owns the process until close, not just until kill() returns.
const {spawn}=require('node:child_process');
async function checkedJob(work){
  let child=null,stopped=false,timer;
  const check=()=>{if(stopped)throw Error('Cancelled before handoff');};
  const cancel=()=>{
    stopped=true;
    if(!child||timer)return;
    const target=child;
    target.kill('SIGINT');
    timer=setTimeout(()=>{if(target===child)target.kill('SIGKILL');},12000);
  };
  const run=(exe,args,extra={})=>new Promise((resolve,reject)=>{
    check();
    const p=child=spawn(exe,args,{stdio:['ignore','inherit','inherit'],windowsHide:true,...extra});
    let failure;
    p.once('error',e=>{failure=e;});
    p.once('close',(code,signal)=>{
      child=null;clearTimeout(timer);timer=null;
      if(stopped)return reject(Error('Cancelled before handoff'));
      if(failure||code!==0)return reject(failure||Error(exe+' failed: '+(signal||code)));
      resolve();
    });
  });
  process.on('SIGINT',cancel);process.on('SIGTERM',cancel);
  try{return await work(run,async()=>{await new Promise(r=>setImmediate(r));check();});}
  finally{
    process.off('SIGINT',cancel);process.off('SIGTERM',cancel);clearTimeout(timer);
  }
}
function staged(output,produce){
  return checkedJob((run,check)=>require('./stage-video').stageVideo(output,async part=>{
    await produce(part,run);
    await check();
  }));
}
module.exports={checkedJob,staged};
