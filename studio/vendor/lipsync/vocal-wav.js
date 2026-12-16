/* Claude API WAV identity module; compact inline source recovered and validated. */
(function(r,f){var m=f();if(typeof module==='object'&&module.exports)module.exports=m;else r.VocalWav=m})(typeof self!=='undefined'?self:this,function(){
"use strict";
var MAXB=128*1048576,KEYS=["version","kind","sha256","bytes","sampleRate","channels","bitsPerSample","sampleFrames"];
function E(m){throw new Error("VocalWav: "+m)}
function u8(b){if(b instanceof Uint8Array)return b;if(b instanceof ArrayBuffer)return new Uint8Array(b);E("bytes must be ArrayBuffer or Uint8Array")}
function tag(a,o){return String.fromCharCode(a[o],a[o+1],a[o+2],a[o+3])}
function inspect(input){var a=u8(input),n=a.length;if(n<44||n>MAXB)E("size out of range");var v=new DataView(a.buffer,a.byteOffset,n);
if(tag(a,0)!=="RIFF")E(tag(a,0)==="RF64"?"RF64 unsupported":"not RIFF");
if(tag(a,8)!=="WAVE")E("not WAVE");if(v.getUint32(4,true)+8!==n)E("RIFF size mismatch");
var p=12,fmt=null,data=null;
while(p<n){if(n-p<8)E("truncated chunk header");var id=tag(a,p),sz=v.getUint32(p+4,true),b=p+8;if(sz>n-b)E("chunk overflow");var nx=b+sz+(sz&1);if(nx>n)E("missing pad byte");
if(id==="fmt "){if(fmt)E("duplicate fmt");if(data)E("fmt after data");if(sz!==16&&!(sz===18&&v.getUint16(b+16,true)===0))E("bad fmt size");
var tg=v.getUint16(b,true);if(tg!==1)E(tg===0xFFFE?"extensible unsupported":tg===3?"float unsupported":"not PCM");
fmt={ch:v.getUint16(b+2,true),sr:v.getUint32(b+4,true),br:v.getUint32(b+8,true),ba:v.getUint16(b+12,true),bps:v.getUint16(b+14,true)};
}else if(id==="data"){if(data)E("duplicate data");if(!fmt)E("data before fmt");if(!sz)E("empty data");data=sz;}p=nx;}
if(p!==n)E("trailing bytes");if(!fmt||!data)E("missing fmt or data");if(fmt.bps!==16)E("not 16-bit");if(fmt.ch!==1&&fmt.ch!==2)E("bad channels");if(fmt.sr<8000||fmt.sr>96000)E("bad sampleRate");if(fmt.ba!==fmt.ch*2)E("bad blockAlign");if(fmt.br!==fmt.sr*fmt.ba)E("bad byteRate");if(data%fmt.ba)E("data not block aligned");return{bytes:n,sampleRate:fmt.sr,channels:fmt.ch,bitsPerSample:16,sampleFrames:data/fmt.ba};}
function uint(x,lo,hi,k){if(typeof x!=="number"||!Number.isSafeInteger(x)||x<lo||x>hi)E("bad "+k)}
function validateBinding(b,fps,totalFrames){if(!b||typeof b!=="object"||Array.isArray(b)||Object.getPrototypeOf(b)!==Object.prototype)E("binding not plain");
var ks=Object.keys(b);if(ks.length!==KEYS.length||Object.getOwnPropertySymbols(b).length||KEYS.some(k=>!Object.hasOwn(b,k)))E("binding keys mismatch");
if(b.version!==1)E("bad version");if(b.kind!=="local-reference-wav")E("bad kind");if(typeof b.sha256!=="string"||!/^[0-9a-f]{64}$/.test(b.sha256))E("bad sha256");
uint(b.bytes,44,MAXB,"bytes");uint(b.sampleRate,8000,96000,"sampleRate");if(b.channels!==1&&b.channels!==2)E("bad channels");if(b.bitsPerSample!==16)E("bad bitsPerSample");
uint(b.sampleFrames,1,Math.floor((b.bytes-44)/(b.channels*2)),"sampleFrames");if(fps!==24&&fps!==25&&fps!==30)E("bad fps");uint(totalFrames,1,fps*1200,"totalFrames");
if(BigInt(b.sampleFrames)*BigInt(fps)!==BigInt(totalFrames)*BigInt(b.sampleRate))E("duration mismatch: sampleFrames*fps != totalFrames*sampleRate");var o={};KEYS.forEach(k=>o[k]=b[k]);return Object.freeze(o);}
function checkBinding(b,bytes,rawSha256,fps,totalFrames){var vb=validateBinding(b,fps,totalFrames);if(typeof rawSha256!=="string"||!/^[0-9a-f]{64}$/.test(rawSha256))E("bad rawSha256");if(rawSha256!==vb.sha256)E("sha256 mismatch");var m=inspect(bytes);["bytes","sampleRate","channels","bitsPerSample","sampleFrames"].forEach(function(k){if(m[k]!==vb[k])E(k+" mismatch")});return vb;}
return{inspect,validateBinding,checkBinding};});