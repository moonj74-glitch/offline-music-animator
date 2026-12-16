/* Moon Vocal Cue Seek Fix - TEST: copy of cue-playback.js d3786b86... with ONE change in seekFrame (frame-centre seek). */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.CuePlayback=factory();})(typeof self!=='undefined'?self:this,function(){
 'use strict';
 // Derived from Vibe's audio-clock controller; GPT fixes actual source loading,
 // cancellation, listener lifetime and pending play races. One audio element
 // and one blob URL per controller, to prevent stale metadata source confusion.
 function createCuePlayback({audio,fps,totalFrames,onFrame,onStatus,raf,cancelRaf}){
  if(!audio||![24,25,30].includes(fps)||!Number.isSafeInteger(totalFrames)||totalFrames<1||totalFrames>fps*1200||typeof raf!=='function'||typeof cancelRaf!=='function')throw Error('Invalid playback setup');
  const expectedDur=totalFrames/fps;
  let generation=0,playSeq=0,rafId=null,ready=false,playing=false,pendingPlay=false,disposed=false,used=false,loadId=null,source=null,cancelLoad=null,seekTarget=null;
  const listeners=[];
  const emit=(state,extra={})=>{try{onStatus?.({state,loadId,...extra});}catch{}};
  function listen(event,fn){audio.addEventListener(event,fn);listeners.push([event,fn]);}
  function stopRaf(){if(rafId!==null){cancelRaf(rafId);rafId=null;}}
  function validDuration(){return Number.isFinite(audio.duration)&&audio.duration>0&&Math.abs(audio.duration-expectedDur)<=1/fps+1e-9;}
  function frameNow(){const t=audio.currentTime;if(!Number.isFinite(t)||t<0)throw Error('Invalid playback clock');return Math.max(0,Math.min(totalFrames-1,Math.floor(t*fps+1e-8)));}
  function publish(){const f=frameNow();onFrame?.(f);return f;}
  function halt(){playSeq++;playing=false;pendingPlay=false;stopRaf();audio.pause();}
  function pause(){if(disposed)return;halt();emit('paused');}
  function fail(reason){try{halt();}catch{}ready=false;seekTarget=null;emit('error',{reason});}
  function tick(token){
    rafId=null;
    if(disposed||!playing||token!==playSeq)return;
    if(audio.paused||audio.ended){playing=false;emit(audio.ended?'ended':'paused');return;}
    try{publish();rafId=raf(()=>tick(token));}catch(e){fail(e.message);}
  }
  listen('ended',()=>{if(disposed||!ready)return;try{publish();halt();emit('ended');}catch(e){fail(e.message);}});
  listen('error',()=>{if(!disposed&&ready)fail('Audio decode or playback error');});
  listen('durationchange',()=>{if(!disposed&&ready&&!validDuration())fail('Audio duration changed or is incompatible');});
  listen('seeked',()=>{if(disposed||!ready||seekTarget===null)return;const requested=seekTarget;seekTarget=null;try{const actual=publish();emit('seeked',{requested,actual});}catch(e){fail(e.message);}});
  async function loadLocal(src,newLoadId){
   if(disposed||used)throw Error('Use a fresh audio element/controller for each new source');
   if(typeof src!=='string'||!src.startsWith('blob:'))throw Error('Only a caller-created local blob URL is accepted');
   used=true;source=src;loadId=newLoadId;const gen=++generation;halt();emit('loading');
   try{
    await new Promise((resolve,reject)=>{
      let settled=false,timer;
      const clean=()=>{clearTimeout(timer);audio.removeEventListener('loadedmetadata',ok);audio.removeEventListener('error',bad);cancelLoad=null;};
      const finish=(err)=>{if(settled)return;settled=true;clean();err?reject(err):resolve();};
      const ok=()=>{if(audio.currentSrc&&audio.currentSrc!==source)return;finish();};
      const bad=()=>finish(Error('Audio cannot be decoded'));
      cancelLoad=()=>finish(Error('Audio load superseded'));
      audio.addEventListener('loadedmetadata',ok);audio.addEventListener('error',bad);
      timer=setTimeout(()=>finish(Error('Audio metadata timed out')),10000);
      try{audio.src=source;audio.load();}catch(e){finish(e);}
    });
    if(disposed||gen!==generation)return false;
    if(!validDuration())throw Error('Audio duration does not match the picture within one frame');
    ready=true;emit('ready',{durationSeconds:audio.duration});return true;
   }catch(e){if(disposed||gen!==generation)return false;fail(e.message);throw e;}
  }
  function seekFrame(frame){
    if(disposed||!ready||!Number.isSafeInteger(frame)||frame<0||frame>=totalFrames)throw Error('Seek requires a valid loaded source and frame');
    halt();const time=frame===0?0:(frame+0.5)/fps;/* seek fix: frame centre */if(time>audio.duration+1e-9)throw Error('Requested frame begins beyond reference audio');
    seekTarget=frame;emit('seeking',{requested:frame});
    try{audio.currentTime=time;if(!audio.seeking){const f=publish();seekTarget=null;emit('seeked',{requested:frame,actual:f});}}catch(e){seekTarget=null;fail(e.message);throw e;}
  }
  async function play(){
   if(disposed||!ready||!validDuration())throw Error('No compatible local audio is loaded');
   if(playing||pendingPlay)return false;
   const token=++playSeq;pendingPlay=true;emit('starting');
   try{
    await audio.play();
    if(disposed||token!==playSeq){if(!playing&&!pendingPlay)audio.pause();return false;}
    pendingPlay=false;if(audio.paused)throw Error('Playback did not start');
    playing=true;emit('playing');rafId=raf(()=>tick(token));return true;
   }catch(e){if(disposed||token!==playSeq)return false;pendingPlay=false;fail(e.message);throw e;}
  }
  function dispose(){
   if(disposed)return;disposed=true;generation++;if(cancelLoad)cancelLoad();
   try{halt();}catch{}for(const [e,f] of listeners)audio.removeEventListener(e,f);
   ready=false;seekTarget=null;
   try{audio.removeAttribute('src');audio.load();}catch{}emit('disposed');
  }
  return {loadLocal,seekFrame,play,pause,dispose,get playing(){return playing;},get ready(){return ready;},get loadId(){return loadId;}};
 }
 return {createCuePlayback};
});
