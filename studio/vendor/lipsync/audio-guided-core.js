(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./vocal-envelope'),require('./vocal-dynamics'));else root.MoonVocalDynamics=factory(root.VocalEnvelope,root.VocalDynamics);})(typeof self!=='undefined'?self:this,function(Envelope,Dynamics){
'use strict';
function need(x,m){if(!x)throw Error(m);}
function pcm(wav,Wav){
 const meta=Wav.inspect(wav);need(meta.channels===1&&meta.bitsPerSample===16&&meta.sampleRate<=48000&&meta.sampleFrames<=1440000,'mono PCM16 only, up to 48 kHz and 1,440,000 samples');
 const v=new DataView(wav.buffer,wav.byteOffset,wav.byteLength);let pos=12;
 while(pos<wav.length){const tag=String.fromCharCode(...wav.subarray(pos,pos+4)),length=v.getUint32(pos+4,true);if(tag==='data'){need(length===meta.sampleFrames*2,'PCM length mismatch');let out=new Int16Array(meta.sampleFrames);for(let i=0;i<out.length;i++)out[i]=v.getInt16(pos+8+i*2,true);return {meta,samples:out};}pos+=8+length+(length&1);}
 throw Error('missing PCM data');
}
function reviewSource({gridBytes,wavBytes,previewBytes},D,Intake,Patch){
 need(previewBytes instanceof Uint8Array&&previewBytes.length>0&&previewBytes.length<=8*1024*1024,'Bound preview byte limit');
 const review=Patch.parseJSON(new TextDecoder('utf-8',{fatal:true}).decode(previewBytes));
 need(review?.source?.totalFrames>=2&&review.source.totalFrames<=720,'Between 2 and 720 frames required');
 Intake.verifyIntake(review,gridBytes,wavBytes,D);
 const data=pcm(wavBytes,D.Wav),envelope=Envelope.measure({samples:data.samples,sampleRate:data.meta.sampleRate,fps:review.source.fps,totalFrames:review.source.totalFrames});
 return {review,previewHash:D.sha(previewBytes),envelope};
}
function candidate(source,opts,core,Patch){
 need(opts && Object.getPrototypeOf(opts)===Object.prototype && Reflect.ownKeys(opts).length===4 && ["start","end","amount","mode"].every(k=>{let x=Object.getOwnPropertyDescriptor(opts,k);return x && "value" in x && x.enumerable;}),"explicit exact candidate controls required");
 const {review,previewHash,envelope}=source;
 const sounds=review.previewKeys.map(k=>core.soundAt(review.spans,k[0]));
 const proposal=Dynamics.apply({keys:review.previewKeys,sounds,energy:envelope.rows.map(r=>r.normalized),...opts});
 const patch=proposal.changedFrames.length?core.createCorrectionPatch(review,previewHash,proposal.edits.map(({frame,opening,roundness})=>({frame,opening,roundness}))):null;
 const proof=patch?Patch.verifyPatch(review,previewHash,patch,core):null;
 need(!proof||JSON.stringify(proof.changedFrames)===JSON.stringify(proposal.changedFrames),'Changed frame mismatch');
 return {proposal,patch,proof,sounds,requiresReview:true,approved:false,renderReady:false};
}
return {pcm,reviewSource,candidate};
});
