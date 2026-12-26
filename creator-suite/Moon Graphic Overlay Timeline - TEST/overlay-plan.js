/* Claude API exact browser overlay plan adapter; data-only. */
(function(root,factory){var m=factory();if(typeof module==="object"&&module&&module.exports)module.exports=m;else root.OverlayPlan=m})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";var MOST=3e9,AX={l:0,c:.5,r:1},AY={t:0,m:.5,b:1},ANCH=["tl","tc","tr","ml","mc","mr","bl","bc","br"],BK=["sha256","bytes","width","height","frames"],SK=["kind"].concat(BK),LK=["source","start","end","offset","x","y","anchor","scale","opacity","fadeIn","fadeOut"],PK=["schemaVersion","kind","approved","fps","base","layers"];
function fail(m){throw Error("OverlayPlan: "+m)}
function obj(o,keys,n){if(!o||typeof o!=="object"||Object.getPrototypeOf(o)!==Object.prototype)fail(n+" must be plain data");
var k=Object.getOwnPropertyNames(o);if(k.length!==keys.length||Object.getOwnPropertySymbols(o).length)fail(n+" keys");
keys.forEach(x=>{let d=Object.getOwnPropertyDescriptor(o,x);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)fail(n+" missing/nondata "+x)});return o;}
function num(v,lo,hi,n){if(typeof v!=="number"||!Number.isFinite(v)||v<lo||v>hi)fail(n+" out of range");return v;}
function int(v,lo,hi,n){num(v,lo,hi,n);if(!Number.isSafeInteger(v))fail(n+" must be integer");return v;}
function validateSource(s,kind){var b=kind==="base";if(!b&&kind!=="png"&&kind!=="mov")fail("bad kind");
obj(s,b?BK:SK,kind);if(!b&&s.kind!==kind)fail("source kind mismatch");if(typeof s.sha256!=="string"||!/^[0-9a-f]{64}$/.test(s.sha256))fail("sha256");int(s.bytes,1,5e8,"bytes");
if(b){int(s.width,160,1920,"width");int(s.height,90,1080,"height");if(s.width%2||s.height%2)fail("base dims must be even");int(s.frames,2,7200,"frames");if(s.width*s.height*s.frames>8e9)fail("base too large");}
else{int(s.width,1,1920,"width");int(s.height,1,1920,"height");if(s.width*s.height>2.1e6)fail("source area");if(kind==="png")int(s.frames,1,1,"frames");else int(s.frames,2,240,"frames");}return s;}
function dims(l){return[Math.max(1,Math.floor(l.source.width*l.scale+.5)),Math.max(1,Math.floor(l.source.height*l.scale+.5))]}
function checkLayer(l,base,i){var n="layer"+i;obj(l,LK,n);var s=l.source;obj(s,SK,n+".source");validateSource(s,s.kind);int(l.start,0,base.frames-1,n+".start");int(l.end,l.start+1,base.frames,n+".end");var d=l.end-l.start;if(s.kind==="png")int(l.offset,0,0,n+".offset");else int(l.offset,0,s.frames-d,n+".offset");num(l.x,-1,2,n+".x");num(l.y,-1,2,n+".y");if(!ANCH.includes(l.anchor))fail(n+".anchor");num(l.scale,.05,4,n+".scale");var wh=dims(l),a=wh[0]*wh[1];if(a>4e6)fail(n+" scaled area");num(l.opacity,0,1,n+".opacity");int(l.fadeIn,0,240,n+".fadeIn");int(l.fadeOut,0,240,n+".fadeOut");if(l.fadeIn+l.fadeOut>=d)fail(n+" fades too long");return{a,d};}
function validate(p){obj(p,PK,"plan");if(p.schemaVersion!==1||p.kind!=="moon-graphic-overlay-test"||p.approved!==false)fail("header");if(![24,25,30].includes(p.fps))fail("fps");
var b=validateSource(p.base,"base"),L=p.layers;if(!Array.isArray(L)||Object.getPrototypeOf(L)!==Array.prototype||L.length<1||L.length>8||Object.getOwnPropertyNames(L).length!==L.length+1||Object.getOwnPropertySymbols(L).length)fail("layers");
var seen=Object.create(null),tot=0,png=0;for(var i=0;i<L.length;i++){let d=Object.getOwnPropertyDescriptor(L,String(i));if(!d||!Object.hasOwn(d,'value')||!d.enumerable)fail('sparse or nondata layers');
var m=checkLayer(L[i],b,i),s=L[i].source;if(s.sha256===b.sha256)fail("source equals base");var sig=SK.map(k=>s[k]).join("|");if(Object.hasOwn(seen,s.sha256)&&seen[s.sha256]!==sig)fail("sha metadata conflict");seen[s.sha256]=sig;tot+=m.a*m.d;if(s.kind==="png")png+=m.a;}
if(tot>MOST)fail("total work");if(png>12e6)fail("png area");return{width:b.width,height:b.height,fps:p.fps,frames:b.frames};}
function work(layers){return layers.reduce((n,l)=>{var wh=dims(l);return n+wh[0]*wh[1]*(l.end-l.start)},0);}
function makeLayer(base,source,used=0){validateSource(base,"base");obj(source,SK,"source");validateSource(source,source.kind);var s={};SK.forEach(k=>s[k]=source[k]);var sc=Math.max(.05,Math.min(1,base.width/s.width,base.height/s.height));var wh=dims({source:s,scale:sc}),room=Math.max(1,Math.floor((MOST-used)/(wh[0]*wh[1])));var d=Math.min(room,base.frames,s.kind==="mov"?s.frames:base.frames);return{source:s,start:0,end:d,offset:0,x:.5,y:.5,anchor:"mc",scale:sc,opacity:1,fadeIn:0,fadeOut:0};}
function layerState(l,f,w,h){if(f<l.start||f>=l.end)return null;var loc=f-l.start,d=l.end-l.start,wh=dims(l),fa=1;
if(l.fadeIn)fa=Math.min(fa,loc/l.fadeIn);if(l.fadeOut)fa=Math.min(fa,(d-1-loc)/l.fadeOut);
return{source_frame:l.source.kind==="png"?0:l.offset+loc,left:Math.floor(l.x*w-AX[l.anchor[1]]*wh[0]+.5),top:Math.floor(l.y*h-AY[l.anchor[0]]*wh[1]+.5),width:wh[0],height:wh[1],opacity:l.opacity*fa};}
return{validate,validateSource,work,makeLayer,layerState};});