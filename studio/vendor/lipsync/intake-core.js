/* Vibe actual intake compiler, adapted UMD and existing review hash validation order. */
(function(r,f){if(typeof module==='object'&&module.exports)module.exports=f();else r.VocalCueIntake=f()})(typeof self!=='undefined'?self:this,function(){
"use strict";
const OPT_KEYS=["gridBytes","wavBytes","gridName","tierName","fps","totalFrames"];
const GRID_MAX=4*1024*1024,WAV_MAX=128*1024*1024;
const exactKeys=(o,ks)=>o&&typeof o==="object"&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const isInt=Number.isSafeInteger;
function canonical(v){if(Array.isArray(v)){if(Object.keys(v).length!==v.length)throw Error('sparse/extra array keys');return "["+v.map(canonical).join(",")+"]";}if(v&&typeof v==="object"){if(Object.getPrototypeOf(v)!==Object.prototype)throw Error('nonplain JSON');return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";}if(v===undefined||typeof v==="number"&&!Number.isFinite(v))throw Error('invalid JSON value');return JSON.stringify(v);}
function checkGridName(name){if(typeof name!=="string"||!/^[^\\/:\x00-\x1f]+\.textgrid$/i.test(name)||name.length>255)throw Error("gridName must be local .TextGrid basename");return name;}
function buildIntake(opts,D){
 if(!exactKeys(opts,OPT_KEYS))throw Error("bad intake options keys");
 const {gridBytes,wavBytes,gridName,tierName,fps,totalFrames}=opts;
 if(!(gridBytes instanceof Uint8Array)||!(wavBytes instanceof Uint8Array))throw Error('expected binary bytes');
 if(gridBytes.length<1||gridBytes.length>GRID_MAX||wavBytes.length<44||wavBytes.length>WAV_MAX)throw Error('source byte limits');
 checkGridName(gridName);if(typeof tierName!=="string"||!tierName.trim()||tierName.length>80)throw Error("bad tierName");
 if(![24,25,30].includes(fps)||!isInt(totalFrames)||totalFrames<=0||totalFrames>fps*1200)throw Error("bad fps/totalFrames");
 const text=D.decodeText(gridBytes),review=D.buildAlignmentPreview({text,tierName,fps,totalFrames});
 const audioBinding=Object.freeze({version:1,kind:"local-reference-wav",sha256:D.sha(wavBytes),...D.Wav.inspect(wavBytes)});
 D.Wav.validateBinding(audioBinding,fps,totalFrames);
 const out={...review,inputFile:gridName,inputSha256:D.sha(gridBytes),audioBinding};
 D.core.validateReview(out);
 if(out.approved!==false||out.renderReady!==false||out.requiresReview!==true)throw Error("review must stay unapproved");return out;
}
function verifyIntake(review,gridBytes,wavBytes,D){
 if(!review||!(gridBytes instanceof Uint8Array)||!(wavBytes instanceof Uint8Array))throw Error("bad verify inputs");
 D.core.validateReview(review);const b=review.audioBinding;if(!b||b.version!==1||b.kind!=="local-reference-wav")throw Error("bad audioBinding");
 if(review.inputSha256!==D.sha(gridBytes))throw Error("grid bytes hash mismatch");
 D.Wav.checkBinding(b,wavBytes,D.sha(wavBytes),review.source.fps,review.source.totalFrames);
 const rebuilt=buildIntake({gridBytes,wavBytes,gridName:review.inputFile,tierName:review.source.tierName,fps:review.source.fps,totalFrames:review.source.totalFrames},D);
 if(canonical(rebuilt)!==canonical(review))throw Error("review does not match independent rebuild");
 return true;
}
return{buildIntake,verifyIntake};});