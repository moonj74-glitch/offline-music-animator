'use strict';
// Accepts the supported complete paired-still schema and verifies every PNG and declared pixel change.
// Identity is the computed manifest digest; compare against your independent receipt when available. Lineage fields are declared, not independently authenticated.
(function(root){const need=(x,m)=>{if(!x)throw Error(m)},hex=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join(''),manifestName='Complete Paired Frame Manifest TEST.json',
 HEX=/^[0-9a-f]{64}$/;
 const TOKENS=new WeakMap,dec=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),stale=()=>Error('Selection changed; verification canceled');
 function valid(g){if(g&&!g())throw stale();}
 function exactManifest(m,sha,expectedSha){
  need(typeof expectedSha==='string'&&(expectedSha===''||HEX.test(expectedSha)),'Optional expected manifest SHA must be 64 lowercase hex');
  if(expectedSha)need(sha===expectedSha,'Selected manifest does not match your expected SHA');
  need(m?.schemaVersion===1&&m.kind==='moon-still-window-paired-frame-sequence-test'&&m.complete===true&&m.approved===false&&m.requiresReview===true&&m.movieRendered===false&&m.externalCalls===0,'Expected complete unapproved still-window paired PNG review; no movie');
  const lineage=['sourceRigReceiptSHA256','sourceRecipeSHA256','sourceChoreographySHA256','sourceWindowPlanSHA256','originalSceneSHA256','candidateSceneSHA256'];
  need(lineage.every(k=>typeof m[k]==='string'&&HEX.test(m[k]))&&m.sourceInputsUnchanged===true,'Missing declared source-lineage hashes or preservation flag');
  need(Number.isInteger(m.sourceFrames)&&m.sourceFrames>=2&&m.sourceFrames<=480&&m.range&&m.range.first>=0&&m.range.last<m.sourceFrames&&m.range.count===m.range.last-m.range.first+1,'Invalid original timeline range');
  const z=PairManifestReview.validate({width:m.width,height:m.height,fps:m.fps,first:m.range.first,last:m.range.last,files:m.files}),p=m.pixelAudit;
  need(z.totalBytes===m.totalBytes&&p?.approved===false&&p.requiresReview===true&&p.width===z.width&&p.height===z.height&&p.first===z.first&&p.last===z.last&&Array.isArray(p.rows)&&p.rows.length===z.count&&eq(p.pixelChangedFrames,z.changedFrames)&&eq(p.selectedButPixelIdentical,z.selectedButIdentical),'Report and files disagree');
  const untouched=z.files.filter(x=>!x.expectedPoseChange).map(x=>x.frame), expected=z.files.filter(x=>x.expectedPoseChange).map(x=>x.frame);
  need(p.unchangedProof&&eq(p.expectedChangedFrames,expected)&&eq(p.unchangedProof.checkedFrames,untouched)&&p.unchangedProof.allZeroDifferingPixels===true&&p.unchangedProof.allBeforeAfterHashesEqual===true,'Untouched-pose declaration differs');
  for(let i=0;i<z.count;i++){const a=z.files[i],b=p.rows[i];need(b&&a.frame===b.frame&&a.expectedPoseChange===b.expectedPoseChange&&a.changedPixels===b.changedPixels&&eq(a.bbox,b.bbox)&&a.maxAbsDiff===b.maxAbsDiff&&a.files.original.rawBgrSHA256===b.beforeSha256&&a.files.candidate.rawBgrSHA256===b.afterSha256&&b.totalPixels===z.width*z.height,'Pixel audit row mismatch '+i);}
  return Object.freeze({z,source:Object.freeze(Object.fromEntries(lineage.map(k=>[k,m[k]]))),expectedMatched:!!expectedSha});
 }
 function fileSet(list){const files=Array.from(list||[]);need(files.length>0&&files.length<=481,'Select one bounded complete frame-pair folder (not a loose image list)');
  const map=new Map();let rootName=null;
  for(const file of files){need(file instanceof File&&typeof file.webkitRelativePath==='string','Expected a local folder-picker File');let path=file.webkitRelativePath.split('/');
   need(path.length===2||path.length===3,'No extra folders or nonrelative paths expected');
   need(/^[A-Za-z0-9 _-]{1,100}$/.test(path[0])&&path.slice(1).every(x=>x&&x!=='.'&&x!=='..'),'Unsafe relative filename');
   if(rootName===null)rootName=path[0];need(rootName===path[0],'Choose exactly one folder');
   const key=path.slice(1).join('/');need(key===manifestName||/^(original|candidate)\/frame-\d{6}\.png$/.test(key),'Unexpected member '+key);
   need(!map.has(key),'Duplicate member '+key);map.set(key,file);}
  return {map,rootName};
 }
 function pngHeader(buf,w,h){const b=new Uint8Array(buf),v=new DataView(buf);need(b.length>=33&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x)&&v.getUint32(8)===13&&String.fromCharCode(...b.slice(12,16))==='IHDR'&&v.getUint32(16)===w&&v.getUint32(20)===h&&b[24]===8&&b[25]===2,'Expected exact opaque RGB8 PNG with manifest dimensions');}
 async function decode(file,desc,w,h,canvas,guard){valid(guard);need(file.size===desc.bytes&&file.size<=12_000_000,'File byte size differs: '+desc.file);const buf=await file.arrayBuffer();valid(guard);need(await hex(buf)===desc.pngSHA256,'PNG SHA-256 mismatch: '+desc.file);pngHeader(buf,w,h);
  const bmp=await createImageBitmap(new Blob([buf],{type:'image/png'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});try{
   valid(guard);need(bmp.width===w&&bmp.height===h,'Decoded dimensions differ');
   let g=canvas.getContext('2d',{willReadFrequently:true});g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='copy';g.clearRect(0,0,w,h);g.drawImage(bmp,0,0);
   const rgba=g.getImageData(0,0,w,h).data,bgr=new Uint8Array(w*h*3);for(let i=0,j=0;i<rgba.length;i+=4,j+=3){need(rgba[i+3]===255,'Image is not fully opaque');bgr[j]=rgba[i+2];bgr[j+1]=rgba[i+1];bgr[j+2]=rgba[i];}
   need(await hex(bgr)===desc.rawBgrSHA256,'Decoded raw BGR hash mismatch: '+desc.file);valid(guard);return bgr;
  }finally{bmp.close();}}
 function diff(a,b,w,h){let changed=0,maxAbsDiff=0,x0=w,y0=h,x1=0,y1=0;for(let i=0,p=0;i<a.length;i+=3,p++){let d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));if(d){changed++;maxAbsDiff=Math.max(maxAbsDiff,d);const x=p%w,y=Math.floor(p/w);x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);}}return{changedPixels:changed,maxAbsDiff,bbox:changed?[x0,y0,x1,y1]:null};}
 async function verifyFileSet(files,progress=()=>{},guard=()=>true,expectedSha=""){const {map,rootName}=fileSet(files),mf=map.get(manifestName);need(mf&&mf.size>0&&mf.size<=2_000_000,'Exact complete paired manifest missing or oversized');
  valid(guard);const bytes=await mf.arrayBuffer(),mh=await hex(bytes);valid(guard);
  const m=BoundCuePatch.parseJSON(dec.decode(bytes)),validated=exactManifest(m,mh,expectedSha),z=validated.z,expected=new Set([manifestName,...z.files.flatMap(r=>[r.files.original.file,r.files.candidate.file])]);need(map.size===expected.size&&[...expected].every(n=>map.has(n)),'Missing, extra or duplicate exact frame files');
  const canvas=document.createElement('canvas');canvas.width=z.width;canvas.height=z.height;let samples=0;
  try{
   for(const row of z.files){valid(guard);const a=await decode(map.get(row.files.original.file),row.files.original,z.width,z.height,canvas,guard),b=await decode(map.get(row.files.candidate.file),row.files.candidate,z.width,z.height,canvas,guard),d=diff(a,b,z.width,z.height);
    need(d.changedPixels===row.changedPixels&&d.maxAbsDiff===row.maxAbsDiff&&eq(d.bbox,row.bbox),'Independent BGR pixel comparison differs at frame '+row.frame);samples++;progress(samples,z.count);}
  }finally{canvas.width=canvas.height=0;}
  valid(guard);const token=Object.freeze({manifestSHA256:mh,rootName,frames:z,checkedPairs:samples,checkedPngFiles:2*samples,approved:false,requiresReview:true,source:validated.source,expectedMatched:validated.expectedMatched});TOKENS.set(token,map);return token;
 }
 async function loadPair(token,frame,guard=()=>true){need(TOKENS.has(token),'Unverified frame set');let row=token.frames.files[frame-token.frames.first];need(row&&row.frame===frame,'Frame outside verified range');valid(guard);const map=TOKENS.get(token);let a=null,b=null;
  async function checkedBitmap(desc){const file=map.get(desc.file),buf=await file.arrayBuffer();valid(guard);need(buf.byteLength===desc.bytes&&await hex(buf)===desc.pngSHA256,'Verified PNG changed before display: '+desc.file);pngHeader(buf,token.frames.width,token.frames.height);valid(guard);return createImageBitmap(new Blob([buf],{type:'image/png'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'});} try{a=await checkedBitmap(row.files.original);valid(guard);b=await checkedBitmap(row.files.candidate);valid(guard);need(a.width===token.frames.width&&a.height===token.frames.height&&b.width===a.width&&b.height===a.height,'Playback decode dimensions changed');return {a,b,row,close(){a.close();b.close();}};}catch(e){a?.close();b?.close();throw e;}}
 root.PairReviewSource=Object.freeze({verifyFileSet,loadPair,diff});
})(window);