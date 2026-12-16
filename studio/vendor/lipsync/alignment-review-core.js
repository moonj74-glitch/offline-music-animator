(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.AlignmentReviewCore=factory();
})(typeof self!=='undefined'?self:this,function(){
 'use strict';
 const HEX=/^[0-9a-f]{64}$/,SOUNDS='REST M B P S T N L F V R W SH TH H K G D AH AA UH EH EE IH OH OO AW AY OW EY'.split(' ');
 const CLOSED=new Set(['REST','M','B','P']);
 const PATCH_KEYS=['schemaVersion','kind','sourcePreviewSha256','sourceAlignmentSha256','fps','totalFrames','corrections','warnings','requiresReview','approved','renderReady'].sort();
 const CORR_KEYS=['frame','expectedOpening','expectedRoundness','opening','roundness'].sort();
 const EDIT_KEYS=['frame','opening','roundness'];
 const fail=m=>{throw Error('AlignmentReviewCore: '+m);};
 const isObj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
 const ctl=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1;
 const sameKeys=(o,keys)=>isObj(o)&&Object.keys(o).length===keys.length&&Object.keys(o).sort().every((x,i)=>x===keys[i]);
 function checkHash(h,name){if(typeof h!=='string'||!HEX.test(h))fail(name+' must be 64 lowercase hex');}
 function validateReview(r){
   if(!isObj(r)||r.schemaVersion!==1||r.kind!=='singing-alignment-review-preview')fail('wrong review schema');
   if(r.approved!==false||r.renderReady!==false||r.requiresReview!==true)fail('review flags invalid');
   checkHash(r.inputSha256,'review.inputSha256');
   const s=r.source;
   if(!isObj(s)||![24,25,30].includes(s.fps)||!Number.isSafeInteger(s.totalFrames)||s.totalFrames<1||s.totalFrames>s.fps*1200||typeof s.tierName!=='string'||!s.tierName.trim())fail('invalid review source');
   const n=s.totalFrames,k=r.previewKeys;
   if(!Array.isArray(k)||k.length!==n)fail('preview keys must cover exactly totalFrames');
   k.forEach((e,i)=>{if(!Array.isArray(e)||e.length!==3||e[0]!==i||!ctl(e[1])||!ctl(e[2]))fail('invalid preview key '+i);});
   const sp=r.spans;
   if(!Array.isArray(sp)||!sp.length||sp.length>n)fail('spans missing or excessive');
   sp.forEach((p,i)=>{if(!Array.isArray(p)||p.length!==2||!Number.isSafeInteger(p[0])||p[0]<0||p[0]>=n||!SOUNDS.includes(p[1])||(i===0?p[0]!==0:p[0]<=sp[i-1][0]))fail('invalid or out-of-order span '+i);});
 }
 function soundAt(spans,frame){let lo=0,hi=spans.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(spans[mid][0]<=frame)lo=mid;else hi=mid-1;}return spans[lo][1];}
 function buildWarnings(review,corrections){
   return corrections.filter(c=>CLOSED.has(soundAt(review.spans,c.frame))&&c.opening>0)
     .map(c=>`frame ${c.frame}: manual correction opens mouth in known ${soundAt(review.spans,c.frame)} span; must be reviewed, never auto-approved`);
 }
 function createCorrectionPatch(review,previewSha256,edits){
   validateReview(review);checkHash(previewSha256,'previewSha256');
   const n=review.source.totalFrames,seen=new Set();
   if(!Array.isArray(edits)||!edits.length||edits.length>n)fail('edits must contain 1..totalFrames entries');
   const copies=edits.map((e,i)=>{
     if(!sameKeys(e,EDIT_KEYS)||!Number.isSafeInteger(e.frame)||e.frame<0||e.frame>=n||!ctl(e.opening)||!ctl(e.roundness))fail('edit '+i+' invalid');
     if(seen.has(e.frame))fail('duplicate edit frame '+e.frame);seen.add(e.frame);
     return {frame:e.frame,opening:e.opening,roundness:e.roundness};
   }).sort((a,b)=>a.frame-b.frame);
   const corrections=copies.map(e=>({frame:e.frame,expectedOpening:review.previewKeys[e.frame][1],expectedRoundness:review.previewKeys[e.frame][2],opening:e.opening,roundness:e.roundness}));
   return {schemaVersion:1,kind:'singing-cue-correction-patch',sourcePreviewSha256:previewSha256,sourceAlignmentSha256:review.inputSha256,
    fps:review.source.fps,totalFrames:n,corrections,warnings:buildWarnings(review,corrections),requiresReview:true,approved:false,renderReady:false};
 }
 function validatePatch(review,patch,hash){
   if(!sameKeys(patch,PATCH_KEYS)||patch.schemaVersion!==1||patch.kind!=='singing-cue-correction-patch')fail('wrong patch shape/schema');
   if(patch.requiresReview!==true||patch.approved!==false||patch.renderReady!==false)fail('patch flags invalid');
   if(patch.sourcePreviewSha256!==hash||patch.sourceAlignmentSha256!==review.inputSha256||patch.fps!==review.source.fps||patch.totalFrames!==review.source.totalFrames)fail('patch source mismatch');
   const c=patch.corrections,n=review.source.totalFrames;
   if(!Array.isArray(c)||!c.length||c.length>n)fail('patch correction count invalid');
   c.forEach((x,i)=>{
     if(!sameKeys(x,CORR_KEYS)||!Number.isSafeInteger(x.frame)||x.frame<0||x.frame>=n||
       i>0&&x.frame<=c[i-1].frame||![x.expectedOpening,x.expectedRoundness,x.opening,x.roundness].every(ctl))fail('invalid, duplicate or unordered correction '+i);
     const old=review.previewKeys[x.frame];if(old[1]!==x.expectedOpening||old[2]!==x.expectedRoundness)fail('expected old key mismatch at frame '+x.frame);
   });
   const w=buildWarnings(review,c);
   if(!Array.isArray(patch.warnings)||patch.warnings.length!==w.length||patch.warnings.some((s,i)=>s!==w[i]))fail('patch warnings mismatch');
 }
 function applyCorrectionPreview(review,patch,hash){
   validateReview(review);checkHash(hash,'previewSha256');validatePatch(review,patch,hash);
   const out=review.previewKeys.map(k=>k.slice());
   patch.corrections.forEach(x=>{out[x.frame]=[x.frame,x.opening,x.roundness];});return out;
 }
 return {createCorrectionPatch,applyCorrectionPreview,validateReview,soundAt,SUPPORTED_SOUNDS:SOUNDS.slice()};
});
