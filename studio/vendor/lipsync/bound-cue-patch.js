/* Perplexity exact patch reopen and JSON scanner; expected-old baseline and full warnings corrected locally. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.BoundCuePatch=factory()})(typeof self!=='undefined'?self:this,function(){
'use strict';
function bad(m){throw Error('BoundCuePatch: '+m)}
function canon(v){if(Array.isArray(v))return '['+v.map(canon).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}';return JSON.stringify(v);}
function parseJSON(text){
 if(typeof text!=='string'||text.length>8*1024*1024)bad('text must be a string up to 8 MiB');var val=JSON.parse(text),i=0,MAXD=64;
 function ws(){while(i<text.length&&' \t\n\r'.includes(text[i]))i++;}
 function str(){var s=i++;while(i<text.length&&text[i]!=='"')i+=text[i]==='\\'?2:1;if(i>=text.length)bad('unclosed string');i++;return JSON.parse(text.slice(s,i));}
 function value(d){if(d>MAXD)bad('nesting too deep');ws();var c=text[i];
 if(c==='{'){i++;var seen=Object.create(null);ws();if(text[i]==='}'){i++;return;}for(;;){ws();var k=str();if(k in seen||k==='__proto__')bad('duplicate or forbidden key '+JSON.stringify(k));seen[k]=1;ws();i++;value(d+1);ws();if(text[i++]==='}')return;}}
 else if(c==='['){i++;ws();if(text[i]===']'){i++;return;}for(;;){value(d+1);ws();if(text[i++]===']')return;}}
 else if(c==='"')str();else{let start=i;while(i<text.length&&!/[\x20\t\r\n,\]}]/.test(text[i]))i++;const token=text.slice(start,i);if(!token||(/^[-\d]/.test(token)&&!Number.isFinite(Number(token))))bad('non-finite or malformed number');}}
 value(0);return val;
}
function verifyPatch(review,rawPreviewSha256,patch,core){
 if(!core||typeof core.validateReview!=='function'||typeof core.applyCorrectionPreview!=='function')bad('core missing');
 if(typeof rawPreviewSha256!=='string'||!/^[0-9a-f]{64}$/.test(rawPreviewSha256))bad('bad preview digest');
 core.validateReview(review);
 const snapR=canon(review),snapP=canon(patch),base=review.previewKeys.map(x=>x.slice()),out=core.applyCorrectionPreview(review,patch,rawPreviewSha256);
 if(!Array.isArray(out)||out.length!==base.length)bad('apply results mismatch');
 const want=new Map(),edits=[],changed=[],same=[];
 for(const c of patch.corrections){if(want.has(c.frame))bad('duplicate frame');want.set(c.frame,c);edits.push({frame:c.frame,opening:c.opening,roundness:c.roundness});}
 out.forEach((r,n)=>{const b=base[n],c=want.get(n);if(!Array.isArray(r)||r.length!==3||!r.every(Number.isFinite)||r[0]!==n||b[0]!==n)bad('malformed frame');
 if(c){if(r[1]!==c.opening||r[2]!==c.roundness||b[1]!==c.expectedOpening||b[2]!==c.expectedRoundness)bad('patch expected/new values mismatch');}
 else if(r[1]!==b[1]||r[2]!==b[2])bad('frame changed outside patch');
 (r[1]!==b[1]||r[2]!==b[2]?changed:same).push(n);
 });
 if(canon(review)!==snapR||canon(patch)!==snapP)bad('review or patch mutated');
 return{editsArray:edits,changedFrames:changed,unchangedFrames:same,warnings:patch.warnings.slice(),requiresReview:true,approved:false,renderReady:false};
}
return{verifyPatch,parseJSON};});