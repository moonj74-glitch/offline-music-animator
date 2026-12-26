'use strict';
const $=i=>document.getElementById(i),S=PairReviewSource,C=PairPlaybackClock;let epoch=0,token=null,clock=null,raf=0,wanted=null,shown=null,inflight=false;
function text(i,t){$(i).textContent=t;}
const controlIds=['play','pause','reset','prev','next','scrub','speed','loop','changed'];
function clearCanvas(id){let c=$(id),g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);}
function controls(v){for(const i of controlIds)$(i).disabled=!v;}
function reset(msg){epoch++;token=null;clock=null;cancelAnimationFrame(raf);raf=0;wanted=null;shown=null;inflight=false;controls(false);clearCanvas('before');clearCanvas('after');text('status',msg);text('identity','');text('request','—');text('display','—');text('metrics','');text('clockStatus','Paused.');$('changed').replaceChildren();$('scrub').min=0;$('scrub').max=0;$('scrub').value=0;}
function state(s){if(!token)return;wanted=s.frame;$('scrub').value=s.frame;text('request','Requested frame '+s.frame);$('play').textContent=s.ended?'Replay from first':'Play';$('play').disabled=s.playing;$('pause').disabled=!s.playing;text('clockStatus',s.playing?'Playing at the selected rate.':s.ended?'End of range.':'Paused.');pump();}
function tick(){if(!clock||!token)return;const s=clock.sample(performance.now());state(s);if(s.playing)raf=requestAnimationFrame(tick);else raf=0;}
function schedule(s){cancelAnimationFrame(raf);raf=0;state(s);if(s.playing)raf=requestAnimationFrame(tick);}
async function pump(){if(inflight||!token||wanted===shown||wanted===null)return;const e=epoch,t=token;inflight=true;
 try{while(e===epoch&&wanted!==null&&wanted!==shown){const f=wanted,p=await S.loadPair(t,f,()=>e===epoch);try{if(e!==epoch)return;if(f!==wanted&&!clock.sample(performance.now()).playing)continue;for(const [id,b] of [['before',p.a],['after',p.b]]){let c=$(id),g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='copy';g.drawImage(b,0,0);}shown=f;text('display','Displayed exact frame '+f+' · '+(p.row.expectedPoseChange?'selected pose':'untouched pose'));text('metrics',p.row.changedPixels+' changed pixels · largest channel difference '+p.row.maxAbsDiff+' · bbox '+(p.row.bbox?p.row.bbox.join(', '):'none'));}finally{p.close();}}}
 catch(err){if(e===epoch){reset('Playback rejected: '+err.message);}}
 finally{if(e===epoch){inflight=false;if(wanted!==shown&&token)pump();}}
}
$('folder').addEventListener('change',()=>reset('Folder selected. Verify it before review.'));
$('expected').addEventListener('input',()=>reset('Expected identity changed. Verify again.'));
$('verify').addEventListener('click',async()=>{reset('Verifying exact local manifest and all PNG bytes / decoded pairs…');const e=epoch;
 try{const t=await S.verifyFileSet($('folder').files,(n,m)=>{if(e===epoch)text('status','Verified '+n+' of '+m+' exact frame pairs…');},()=>e===epoch,$('expected').value.trim().toLowerCase());
  if(e!==epoch)return;token=t;const f=t.frames;for(const id of ['before','after']){$(id).width=f.width;$(id).height=f.height;$(id).style.aspectRatio=f.width+'/'+f.height;}clock=C.create({first:f.first,last:f.last,fps:f.fps,speed:Number($('speed').value),loop:$('loop').checked});$('scrub').min=f.first;$('scrub').max=f.last;$('scrub').value=f.first;for(const n of [...new Set([f.first,...f.changedFrames])]){let o=document.createElement('option');o.value=n;o.textContent='Frame '+n+(f.changedFrames.includes(n)?' · changed':' · first');$('changed').append(o);}controls(true);
  text('status','Verified '+t.checkedPairs+' paired frames and '+t.checkedPngFiles+' actual PNG files. Review only.');text('identity','Exact manifest SHA-256 '+t.manifestSHA256+'\n'+f.count+' frames at '+f.fps+' FPS · '+f.changedFrames.length+' frames with changed pixels · '+f.unchangedFrames.length+' pixel-identical frames · '+f.totalBytes+' PNG bytes\n'+(t.expectedMatched?'Expected manifest digest matched.':'No independent expected digest was supplied; content consistency only.')+' Declared source lineage is not independently authenticated; creative approval remains false.');state(clock.reset(performance.now()));
 }catch(err){if(e===epoch)reset('Folder rejected: '+err.message);}
});
$('play').addEventListener('click',()=>{if(clock){const now=performance.now(),s=clock.sample(now);schedule(s.ended?clock.play(now,token.frames.first):clock.play(now));}});
$('pause').addEventListener('click',()=>clock&&schedule(clock.pause(performance.now())));$('reset').addEventListener('click',()=>clock&&schedule(clock.reset(performance.now())));
$('scrub').addEventListener('input',()=>clock&&schedule(clock.seek(Number($('scrub').value),performance.now())));
$('changed').addEventListener('change',()=>clock&&schedule(clock.seek(Number($('changed').value),performance.now())));
for(const [id,d] of [['prev',-1],['next',1]])$(id).addEventListener('click',()=>{if(clock){const now=performance.now(),f=clock.sample(now).frame;schedule(clock.seek(Math.max(token.frames.first,Math.min(token.frames.last,f+d)),now));}});
for(const id of ['speed','loop'])$(id).addEventListener('change',()=>clock&&schedule(clock.setOptions({speed:Number($('speed').value),loop:$('loop').checked},performance.now())));
reset('Choose a supported local paired PNG folder and optionally enter its independent manifest digest.');
