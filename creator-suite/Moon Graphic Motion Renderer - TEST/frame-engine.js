(function(){'use strict';
const P=window.FoundryProject,A=window.GraphicMotion,M=window.MotifLib,F=window.AtmosphereEngine;
const PARTS=['composite','plate','texture','atmosphere'],MK=['mode','strength','seed','fps','totalFrames'],MAXF=240,MAXD=1920,MAXPX=2100000;
function fail(m){throw Error('GraphicFrameRenderer: '+m);}
function mk(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;c.getContext('2d',{willReadFrequently:true});return c;}
function ctx2(c){const x=c.getContext('2d');if(!x)fail('2d context unavailable');return x;}
function reset(x){x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.globalCompositeOperation='source-over';x.filter='none';}
function b64(c){const u=c.toDataURL('image/png'),i=u.indexOf(',');if(!u.startsWith('data:image/png;base64,')||i<0)fail('PNG encode failed');return u.slice(i+1);}
function alpha(c){const x=ctx2(c);reset(x);const d=x.getImageData(0,0,c.width,c.height).data;let lo=255,hi=0;for(let i=3;i<d.length;i+=4){const a=d[i];if(a<lo)lo=a;if(a>hi)hi=a;}return d.length?{alphaMin:lo,alphaMax:hi}:{alphaMin:0,alphaMax:0};}
function vMotion(m){if(!m||typeof m!=='object'||Array.isArray(m)||Object.getPrototypeOf(m)!==Object.prototype)fail('motion must be plain object');const k=Object.keys(m).sort();if(k.length!==MK.length||k.some((v,i)=>v!==[...MK].sort()[i]))fail('motion keys must be exactly '+MK.join(','));if(!Number.isInteger(m.totalFrames)||m.totalFrames<2||m.totalFrames>MAXF||![24,25,30].includes(m.fps))fail('invalid timeline');return {mode:m.mode,strength:m.strength,seed:m.seed,fps:m.fps,totalFrames:m.totalFrames};}
function createFrameRenderer(project,motion,part='composite'){
 if(!PARTS.includes(part))fail('part must be '+PARTS.join('/'));const proj=P.normalize(project),mo=vMotion(motion),W=proj.scene.width,H=proj.scene.height;
 if(!Number.isInteger(W)||!Number.isInteger(H)||W<320||H<320||W>MAXD||H>MAXD||W*H>MAXPX)fail('dimensions exceed limits');
 const animOpt=f=>({mode:mo.mode,strength:mo.strength,seed:mo.seed,fps:mo.fps,totalFrames:mo.totalFrames,frame:f});
 const probe=A.animate(proj.scene,animOpt(0));if(!probe||!Array.isArray(probe.layers))fail('animate invalid');
 const st={plateRenders:0,staticPngEncodes:0,framesRendered:0,staticCacheHits:0};let plate=null,staticRes=null;const frameC=mk(W,H);
 function getPlate(){if(!plate){plate=mk(W,H);const x=ctx2(plate);reset(x);x.clearRect(0,0,W,H);P.drawPlate(plate,proj);reset(x);st.plateRenders++;}return plate;}
 function staticPart(){if(staticRes){st.staticCacheHits++;return staticRes;}let c;if(part==='plate')c=getPlate();else{c=mk(W,H);const x=ctx2(c);reset(x);x.clearRect(0,0,W,H);P.drawTextureOnly(c,proj);reset(x);}const a=alpha(c);staticRes=Object.freeze({width:W,height:H,alphaMin:a.alphaMin,alphaMax:a.alphaMax,data:b64(c)});st.staticPngEncodes++;if(part==='texture')c.width=c.height=0;return staticRes;}
 function renderFrame(frame){if(!Number.isInteger(frame)||frame<0||frame>=mo.totalFrames)fail('frame out of range');let out;
  if(part==='plate'||part==='texture'){const s=staticPart();out={frame,width:W,height:H,alphaMin:s.alphaMin,alphaMax:s.alphaMax,data:s.data};}
  else{const x=ctx2(frameC);reset(x);x.clearRect(0,0,W,H);
   if(part==='atmosphere'){P.drawOverlay(frameC,proj,animOpt(frame));reset(x);}
   else{x.drawImage(getPlate(),0,0);const scene=A.animate(proj.scene,animOpt(frame));for(const layer of scene.layers){if(!layer.visible)continue;M.drawMotif(x,layer.motif);}reset(x);if(proj.atmosphere)F.drawAtmosphere(x,{...proj.atmosphere,frame,totalFrames:mo.totalFrames});reset(x);}
   const a=alpha(frameC);out={frame,width:W,height:H,alphaMin:a.alphaMin,alphaMax:a.alphaMax,data:b64(frameC)};}
  st.framesRendered++;return out;}
 return Object.freeze({width:W,height:H,fps:mo.fps,totalFrames:mo.totalFrames,renderFrame,stats:()=>({part,plateCached:!!plate,staticCached:!!staticRes,plateRenders:st.plateRenders,staticPngEncodes:st.staticPngEncodes,staticCacheHits:st.staticCacheHits,framesRendered:st.framesRendered})});}
window.GraphicFrameRenderer=Object.freeze({createFrameRenderer});
})();
