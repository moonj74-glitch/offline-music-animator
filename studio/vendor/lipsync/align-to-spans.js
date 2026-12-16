'use strict';
// Vibe API-side design, reviewed and tightened by GPT against actual phraseKeys.
// No audio I/O or model inference. Frame spans are editable PREVIEWS only if
// diagnostics require review. Unknown phonemes never receive invented shapes.
const SUPPORTED_FPS=Object.freeze([24,25,30]);
const PHONES=new Set(["REST","M","B","P","S","T","N","L","F","V","R","W","SH","TH","H","K","G","D","AH","AA","UH","EH","EE","IH","OH","OO","AW","AY","OW","EY"]);
const CLOSED=new Set(["M","B","P"]);
const VOWELS=new Set(["AH","AA","UH","EH","EE","IH","OH","OO","AW","AY","OW","EY","IY","UW","AO"]);
const ALIASES=Object.freeze({IY:"EE",UW:"OO",AO:"OH"});
const EPS_SECONDS=1e-9, EPS_FRAME=1e-8;
function normalizePhone(raw){
  if(typeof raw!=="string")return null;
  let token=raw.trim().toUpperCase();
  if(token.startsWith("EN/"))token=token.slice(3);
  if(token.includes("/"))return null;
  const m=/^([A-Z]+)([0-2])$/.exec(token);
  if(m){if(!VOWELS.has(m[1]))return null;token=m[1];}
  if(["REST","SP","SIL"].includes(token))return {sound:"REST",alias:token!=="REST",approximate:false};
  if(PHONES.has(token))return {sound:token,alias:false,approximate:false};
  if(Object.hasOwn(ALIASES,token))return {sound:ALIASES[token],alias:true,approximate:true};
  return null;
}
function toFrame(seconds,fps){return Math.floor(seconds*fps+0.5+EPS_FRAME);}
function alignToSpans(intervals,fps,opts={}){
  if(!SUPPORTED_FPS.includes(fps))throw Error("Unsupported fps; use 24, 25 or 30.");
  if(!Array.isArray(intervals)||intervals.length>20000)throw Error("Expected at most 20,000 alignment intervals.");
  if(!opts||typeof opts!=="object"||Array.isArray(opts))throw Error("Expected options object.");
  const {totalFrames,minConfidence=0.5}=opts;
  if(!Number.isSafeInteger(totalFrames)||totalFrames<1||totalFrames>fps*60*20)throw Error("Positive exact picture frame count required (max 20 min).");
  if(!Number.isFinite(minConfidence)||minConfidence<0||minConfidence>1)throw Error("Confidence threshold must be 0–1.");
  const duration=totalFrames/fps, spans=[],diagnostics=[],normalized=[];
  let cursor=0,lastEnd=0,lastStart=-1;
  function put(f,s){
    if(!Number.isSafeInteger(f)||f<0||f>=totalFrames||spans.length&&f<=spans.at(-1)[0])throw Error("Internal frame ordering error.");
    if(spans.length&&spans.at(-1)[1]===s)return;
    spans.push([f,s]);
  }
  function diagnostic(type,index,iv,detail,requiresReview=true){
    diagnostics.push({type,index,phone:iv?.phone??null,startSeconds:iv?.startSeconds??null,
      endSeconds:iv?.endSeconds??null,detail,requiresReview});
  }
  for(let i=0;i<intervals.length;i++){
    const iv=intervals[i],s=iv?.startSeconds,e=iv?.endSeconds;
    if(!Number.isFinite(s)||!Number.isFinite(e)||s<0||e<=s)throw Error(`Invalid duration at interval ${i}.`);
    if(s<lastStart-EPS_SECONDS)throw Error(`Nonmonotonic interval ${i}.`);
    if(s<lastEnd-EPS_SECONDS)throw Error(`Overlapping interval ${i}; no timing shifted.`);
    if(e>duration+EPS_SECONDS||s>=duration)throw Error(`Interval ${i} clipping refused; exceeds exact picture duration.`);
    lastStart=s;lastEnd=e;
    const f0=toFrame(s,fps),f1=toFrame(e,fps);
    if(f0<cursor||f0>totalFrames||f1>totalFrames||f1<f0)throw Error(`Rounded frame bounds invalid at interval ${i}.`);
    const conf=iv?.confidence;
    if(conf!==undefined&&(!Number.isFinite(conf)||conf<0||conf>1))throw Error(`Invalid confidence at interval ${i}.`);
    const mapped=normalizePhone(iv.phone);
    if(!mapped)diagnostic("unknown-phone",i,iv,"Unmapped phone is REST for preview, requires manual correction.");
    else if(mapped.approximate)diagnostic("approximate-viseme",i,iv,`Explicit visual alias to ${mapped.sound}; check character mouth.`);
    if(conf!==undefined&&conf<minConfidence)diagnostic("low-confidence",i,iv,`Confidence ${conf} below ${minConfidence}; not used as mouth intensity.`);
    const sound=mapped?.sound??"REST";
    normalized.push({index:i,phone:iv.phone,startSeconds:s,endSeconds:e,startFrame:f0,endFrame:f1,sound,...(conf===undefined?{}:{confidence:conf})});
    if(f0>cursor&&cursor<totalFrames){put(cursor,"REST");cursor=f0;}
    if(f0===f1){
      diagnostic(CLOSED.has(sound)?"subframe-closure-lost":"subframe-lost",i,iv,"No distinct frame exists; no expansion or timing shift.");
      continue;
    }
    put(f0,sound);cursor=f1;
  }
  if(cursor<totalFrames)put(cursor,"REST");
  if(!spans.length)put(0,"REST");
  if(!intervals.length)diagnostic("no-alignment",null,null,"Rest-only preview; no pronunciation evidence.");
  if(spans[0][0]!==0)throw Error("Internal missing frame 0.");
  return {spans,totalFrames,fps,normalized,diagnostics,requiresReview:diagnostics.some(x=>x.requiresReview)};
}
module.exports={alignToSpans,normalizePhone,toFrame,SUPPORTED_FPS,PHONES};
