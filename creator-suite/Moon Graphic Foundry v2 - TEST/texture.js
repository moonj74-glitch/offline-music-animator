(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.TextureEngine=factory();})(typeof self!=="undefined"?self:this,function(){"use strict";
var STYLES=["none","grain","paper","linen","halftone","stipple","scanline"],SPEC_KEYS=["style","width","height","palette","seed","strength","scale"],HEX_RE=/^#[0-9a-fA-F]{6}$/,MAX_PIXELS=2100000,MAX_MARKS=12000;
function exactKeys(o,keys){if(!o||typeof o!=="object"||Array.isArray(o)||![Object.prototype,null].includes(Object.getPrototypeOf(o)))return false;var ks=Object.keys(o);return ks.length===keys.length&&ks.every(k=>keys.indexOf(k)>=0);}
function isInt(v){return typeof v==="number"&&isFinite(v)&&Math.floor(v)===v;}
function validateTexture(spec){var errors=[];if(!exactKeys(spec,SPEC_KEYS))return{ok:false,errors:["spec: bad keys"]};if(STYLES.indexOf(spec.style)<0)errors.push("style");
if(!isInt(spec.width)||!isInt(spec.height)||spec.width<320||spec.height<320||spec.width>1920||spec.height>1920)errors.push("width/height");else if(spec.width*spec.height>MAX_PIXELS)errors.push("too many pixels");if(!Array.isArray(spec.palette)||spec.palette.length!==5||!Array.from(spec.palette).every(c=>typeof c==="string"&&HEX_RE.test(c)))errors.push("palette");if(!isInt(spec.seed)||spec.seed<0||spec.seed>4294967295)errors.push("seed");if(typeof spec.strength!=="number"||!isFinite(spec.strength)||spec.strength<0||spec.strength>1)errors.push("strength");if(!isInt(spec.scale)||spec.scale<1||spec.scale>5)errors.push("scale");return{ok:errors.length===0,errors};}
function mulberry32(a){return function(){a|=0;a=(a+0x6D2B79F5)|0;var t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}
function drawTexture(ctx,spec){var v=validateTexture(spec);if(!v.ok)throw Error("invalid texture: "+v.errors.join("; "));if(!ctx||typeof ctx.save!=="function")throw Error("bad ctx");if(spec.style==="none"||spec.strength===0)return{style:spec.style,marks:0};var w=spec.width,h=spec.height,s=spec.strength,sc=spec.scale,rnd=mulberry32(spec.seed),marks=0;
ctx.save();try{ctx.setTransform(1,0,0,1,0,0);ctx.globalCompositeOperation="source-over";ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();function col(){return spec.palette[Math.floor(rnd()*5)%5];}
function dot(x,y,r,a){if(marks>=MAX_MARKS||x<0||y<0||x>w||y>h)return;marks++;ctx.globalAlpha=Math.min(1,a*s);ctx.fillStyle=col();ctx.beginPath();ctx.arc(x,y,r,0,6.2832);ctx.fill();}
function rect(x,y,rw,rh,a){if(marks>=MAX_MARKS)return;marks++;ctx.globalAlpha=Math.min(1,a*s);ctx.fillStyle=col();ctx.fillRect(x,y,rw,rh);}
var i,x,y,n;if(spec.style==="grain"){n=Math.min(MAX_MARKS,Math.floor(w*h/(140+sc*45)));for(i=0;i<n;i++)dot(rnd()*w,rnd()*h,(.4+rnd()*.8)*(.55+sc*.22),.5);}
else if(spec.style==="paper"){n=Math.min(MAX_MARKS,Math.floor(w*h/(2400+sc*500)));for(i=0;i<n;i++)rect(rnd()*w,rnd()*h,(1+rnd()*2)*(.65+sc*.2),(1+rnd()*2)*(.65+sc*.2),.35);}
else if(spec.style==="linen"){var step=6*sc;for(y=0;y<h&&marks<MAX_MARKS;y+=step)rect(0,y,w,1,.22);for(x=step;x<w&&marks<MAX_MARKS;x+=step)rect(x,0,1,h,.22);}
else if(spec.style==="halftone"){var sp=8*sc+6;for(y=sp/2;y<h&&marks<MAX_MARKS;y+=sp)for(x=sp/2;x<w&&marks<MAX_MARKS;x+=sp){var m=.25+.75*Math.abs(Math.sin(x*.01+y*.013));dot(x,y,Math.max(.5,sp*.42*m),.55);}}
else if(spec.style==="stipple"){var clusters=Math.min(Math.floor(MAX_MARKS/12),Math.floor(w*h/9000));for(i=0;i<clusters;i++){var cx=rnd()*w,cy=rnd()*h;for(var k=0;k<12;k++)dot(cx+(rnd()-.5)*14*sc,cy+(rnd()-.5)*14*sc,.4+rnd()*.9,.5);}}
else if(spec.style==="scanline"){for(y=0;y<h&&marks<MAX_MARKS;y+=2*sc)rect(0,y,w,1,.25);}}
finally{ctx.restore();}return{style:spec.style,marks};}
return{styles:STYLES,validateTexture,drawTexture};
});
