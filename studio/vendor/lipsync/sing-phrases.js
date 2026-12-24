'use strict';
// Frame indices, not floating-point seconds, are authoritative. The following
// shapes are starting points for a stylized muzzle, not a phonetic recognizer.
// opening, roundness. AI/AY and OW glide into a second target near release.
const shapes = Object.freeze({
  REST:[0,0], M:[0,0], B:[0,0], P:[0,0],
  S:[.10,.03], T:[.14,.08], N:[.19,.08], L:[.27,.04], F:[.12,.14],
  V:[.14,.15], R:[.38,.57], W:[.29,.94], SH:[.21,.70], TH:[.22,.08],
  H:[.41,.17], K:[.24,.15], G:[.23,.12], D:[.18,.1],
  AH:[.92,.12], AA:[.97,.07], UH:[.55,.18], EH:[.62,.08], EE:[.41,.02],
  IH:[.54,.06], OH:[.74,.76], OO:[.43,.96], AW:[.79,.53],
  AY:[.92,.08,.40,.025], OW:[.73,.68,.38,.93], EY:[.63,.09,.39,.02]
});
const mix = (a,b,u)=>a+(b-a)*u;
const ease = u=>u*u*(3-2*u);

function phraseKeys(spans, frames, fps) {
  if(!Array.isArray(spans)||!spans.length||spans.length>frames) throw Error('Expected timed sound spans');
  const segments=[];
  let previous=-1;
  for(const row of spans) {
    if(!Array.isArray(row)||row.length<2||row.length>3)throw Error('Expected [first frame, sound, optional intensity]');
    const [start,sound,intensity=1]=row;
    if(!Number.isInteger(start)||start<=previous||start>=frames||(previous<0&&start!==0))
      throw Error('Start at frame 0 and increase within the shot');
    if(typeof sound!=='string'||!Object.hasOwn(shapes,sound))throw Error('Unknown sound. See sing --sounds');
    if(!Number.isFinite(intensity)||intensity<.1||intensity>1.5)throw Error('Use intensity between 0.1 and 1.5');
    previous=start;
    const last=segments.at(-1);
    if(last?.sound===sound&&last.intensity===intensity)continue;
    segments.push({start,sound,intensity});
  }
  const targets=[], pinned=[];
  for(const [i,{start,sound,intensity}] of segments.entries()){
    const length=(segments[i+1]?.start??frames)-start;
    const [open,round,endOpen=open,endRound=round]=shapes[sound];
    for(let j=0;j<length;j++){
      const t=j/Math.max(1,length-1);
      const glide=ease(Math.max(0,(t-.50)*2));
      // Keep the centre of a sustained vowel steady, with one slight natural
      // taper. No added cycles and no random shift of consonant boundaries.
      const taper=length>=.32*fps && open>=.4 ? 1-.07*ease(t) : 1;
      targets.push([Math.min(1,mix(open,endOpen,glide)*intensity*taper),mix(round,endRound,glide)]);
      pinned.push(open===0);
    }
  }
  // Blend neighbouring targets only at the nearest edges of a span.
  // Rounded lips anticipate the vowel slightly. A closure always wins.
  const radius=Math.max(1,Math.round(fps*.067));
  return targets.map((_,f)=>{
    if(pinned[f])return [f,0,0];
    const axes=[0,1].map(axis=>{
      let sum=0, weight=0;
      for(let k=-radius;k<=radius;k++){
        const w=(radius+1-Math.abs(k))*(axis===1 && k>0?1.55:1);
        const j=Math.max(0,Math.min(frames-1,f+k));
        const other=(Math.abs(k)>1&&pinned[f+Math.sign(k)]) ? 0 : targets[j][axis];
        sum+=w*other;weight+=w;
      }
      return Number((sum/weight).toFixed(4));
    });
    return [f,...axes];
  });
}
module.exports={phraseKeys,shapes};
