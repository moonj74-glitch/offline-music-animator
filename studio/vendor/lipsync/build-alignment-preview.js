'use strict';
// Vibe Code orchestration draft, hardened locally by GPT.
// This deliberately cannot authorize or automatically create a singing render.
const {parseTextGrid}=require('./textgrid-phones.js');
const {alignToSpans,PHONES,SUPPORTED_FPS}=require('./align-to-spans.js');
const {phraseKeys}=require('./sing-phrases.js');
const TOL=1e-9;
const fail=m=>{throw Error('buildAlignmentPreview: '+m);};
function validateKeys(keys,totalFrames){
  if(!Array.isArray(keys)||keys.length!==totalFrames)fail('expected exact one key per picture frame');
  for(let i=0;i<keys.length;i++){
    const k=keys[i];
    if(!Array.isArray(k)||k.length!==3||k[0]!==i)fail('missing or out-of-order key frame');
    if(![k[1],k[2]].every(x=>Number.isFinite(x)&&x>=0&&x<=1))fail('invalid mouth control range');
  }
}
function validateSerializable(value){
  if(value===null||typeof value==='string'||typeof value==='boolean')return;
  if(typeof value==='number'){if(!Number.isFinite(value))fail('nonfinite JSON value');return;}
  if(Array.isArray(value)){for(const x of value)validateSerializable(x);return;}
  if(value&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype){
    for(const v of Object.values(value))validateSerializable(v);return;
  }
  fail('unsupported/non-serializable value');
}
function buildAlignmentPreview(input){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('expected options object');
  const {text,tierName,fps,totalFrames}=input;
  if(typeof text!=='string'||text.length===0)fail('nonempty TextGrid text required');
  if(typeof tierName!=='string'||tierName.trim()==='')fail('explicit tier name required');
  if(!SUPPORTED_FPS.includes(fps))fail('fps must be 24, 25 or 30');
  if(!Number.isSafeInteger(totalFrames)||totalFrames<1||totalFrames>fps*60*20)fail('exact positive frame count required (max 20 minutes)');
  const grid=parseTextGrid(text,tierName);
  if(!grid||grid.tierName!==tierName||grid.xmin!==0||!Number.isFinite(grid.xmax)||!Array.isArray(grid.intervals)||grid.intervals.length===0)fail('malformed or unselected grid');
  const expected=totalFrames/fps;
  if(Math.abs(grid.xmax-expected)>TOL)fail(`grid duration ${grid.xmax}s differs from exact frame duration ${expected}s; no clipping or retiming`);
  const aligned=alignToSpans(grid.intervals,fps,{totalFrames,minConfidence:0.5});
  if(!aligned||aligned.fps!==fps||aligned.totalFrames!==totalFrames||
      !Array.isArray(aligned.spans)||!aligned.spans.length||!Array.isArray(aligned.normalized)||
      aligned.normalized.length!==grid.intervals.length||!Array.isArray(aligned.diagnostics)||
      typeof aligned.requiresReview!=='boolean')fail('malformed alignment adapter result');
  let last=-1;
  for(const entry of aligned.spans){
    if(!Array.isArray(entry)||entry.length!==2||!Number.isSafeInteger(entry[0])||entry[0]<=last||
      entry[0]<0||entry[0]>=totalFrames||!PHONES.has(entry[1]))fail('invalid span returned by adapter');
    last=entry[0];
  }
  if(aligned.spans[0][0]!==0)fail('spans must begin at frame zero');
  for(let i=0;i<aligned.normalized.length;i++){
    const n=aligned.normalized[i],g=grid.intervals[i];
    if(n.index!==i||n.phone!==g.phone||n.startSeconds!==g.startSeconds||n.endSeconds!==g.endSeconds||
      !Number.isSafeInteger(n.startFrame)||!Number.isSafeInteger(n.endFrame)||n.startFrame<0||
      n.endFrame<n.startFrame||n.endFrame>totalFrames||!PHONES.has(n.sound))fail('normalized original timing unexpectedly changed');
  }
  for(const d of aligned.diagnostics)if(!d||typeof d.type!=='string'||typeof d.detail!=='string'||typeof d.requiresReview!=='boolean')fail('malformed diagnostic');
  const keys=phraseKeys(aligned.spans,totalFrames,fps);validateKeys(keys,totalFrames);
  const output={
    schemaVersion:1,kind:'singing-alignment-review-preview',approved:false,renderReady:false,
    // Even a clean timing import still requires human/artist review.
    requiresReview:true,timingDiagnosticsRequireReview:aligned.requiresReview,
    source:{format:'Praat TextGrid text',tierName,fps,totalFrames,gridStartSeconds:grid.xmin,
      gridDurationSeconds:grid.xmax,intervalCount:grid.intervals.length},
    spans:aligned.spans,normalized:aligned.normalized,diagnostics:aligned.diagnostics,
    warnings:aligned.diagnostics.map(d=>`${d.type}: ${d.detail}`),previewKeys:keys
  };
  validateSerializable(output);
  return output;
}
module.exports={buildAlignmentPreview,validateKeys,validateSerializable};
