/* Claude API fallback packet validator; adapted to exact base/no-kind and overlay.kind schema. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.OverlayPacket=factory()})(typeof self!=='undefined'?self:this,function(){
'use strict';
const MiB=1048576,CAP=24*MiB,PNG_MAX=2*MiB,FILE_MAX=500000000,HEX=/^[0-9a-f]{64}$/,EXT={base:/\.(mp4|mov|m4v)$/i,png:/\.png$/i,mov:/\.mov$/i},BAD=new Set(['__proto__','constructor','prototype']);
const fail=m=>{throw Error('OverlayPacket: '+m)};
function parseJSON(text){
 if(typeof text!=='string'||text.length>CAP)fail('bad text/size');const value=JSON.parse(text),st=[];let i=0;const n=text.length,num=/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
 while(i<n){const c=text[i];if(c==='{'||c==='['){if(st.length>=64)fail('nesting > 64');st.push(c==='{'?{o:true,k:new Set(),ek:true}:{o:false});i++;}
 else if(c==='}'||c===']'){st.pop();i++;}else if(c===','){const t=st.at(-1);if(t&&t.o)t.ek=true;i++;}
 else if(c==='"'){let j=i+1;while(j<n&&text[j]!=='"')j+=text[j]==='\\'?2:1;const t=st.at(-1);if(t&&t.o&&t.ek){const key=JSON.parse(text.slice(i,j+1));if(BAD.has(key))fail('forbidden key');if(t.k.has(key))fail('duplicate key');t.k.add(key);t.ek=false;}i=j+1;}
 else if(c==='-'||(c>='0'&&c<='9')){num.lastIndex=i;const m=num.exec(text);if(!m||!Number.isFinite(Number(m[0])))fail('non-finite number');i+=m[0].length;}else i++;}
 return value;
}
const plain=o=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===Object.prototype;
function exact(o,keys,what){if(!plain(o)||Object.getOwnPropertyNames(o).length!==keys.length||Object.getOwnPropertySymbols(o).length)fail(what+' keys');for(let k of keys){let d=Object.getOwnPropertyDescriptor(o,k);if(!d||!Object.hasOwn(d,'value')||!d.enumerable)fail(what+' nondata/missing '+k);}}
const isInt=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
function dense(a,n){return Array.isArray(a)&&a.length===n&&Object.getOwnPropertyNames(a).length===n+1&&!Object.getOwnPropertySymbols(a).length&&Array.from({length:n},(_,i)=>{let d=Object.getOwnPropertyDescriptor(a,i);return !!d&&Object.hasOwn(d,'value')&&d.enumerable}).every(Boolean);}
function decode(s){
 if(typeof s!=='string'||s.length<4||s.length%4!==0||s.length>Math.ceil(PNG_MAX/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))fail('bad base64');const pad=s.endsWith('==')?2:s.endsWith('=')?1:0;if((s.length/4)*3-pad>PNG_MAX)fail('png > 2MiB');
 let b,back;if(typeof atob==='function'){const bin=atob(s);b=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)b[i]=bin.charCodeAt(i);let r='';for(let i=0;i<b.length;i+=8192)r+=String.fromCharCode.apply(null,b.subarray(i,i+8192));back=btoa(r);}else{const buf=Buffer.from(s,'base64');b=new Uint8Array(buf);back=buf.toString('base64');}
 if(back!==s)fail('non-canonical base64');return b;
}
function checkPNG(b,m){const sig=[137,80,78,71,13,10,26,10];if(b.length<33||sig.some((v,i)=>b[i]!==v))fail('png signature');if(b[8]|b[9]|b[10]||b[11]!==13||String.fromCharCode(b[12],b[13],b[14],b[15])!=='IHDR')fail('IHDR');const u=o=>((b[o]<<24)>>>0)+(b[o+1]<<16)+(b[o+2]<<8)+b[o+3],ratio=Math.min(1,320/Math.max(m.width,m.height)),w=Math.max(1,Math.floor(m.width*ratio+.5)),h=Math.max(1,Math.floor(m.height*ratio+.5));if(u(16)!==w||u(20)!==h)fail('unexpected sample dimensions');}
async function entry(e,role,adapter,sha,budget){exact(e,['metadata','samples'],role);const m=e.metadata;const kind=role==='base'?'base':m?.kind;adapter.validateSource(m,kind);
const want=[...new Set([0,Math.floor((m.frames-1)/2),m.frames-1])];if(!dense(e.samples,want.length))fail(role+' sample count');const samples=[];
for(let i=0;i<want.length;i++){const s=e.samples[i];exact(s,['frame','sha256','pngBase64'],'sample');if(s.frame!==want[i])fail('sample order/frame');if(typeof s.pngBase64!=='string'||(budget.n+=s.pngBase64.length)>CAP)fail('aggregate > 24MiB');const bytes=decode(s.pngBase64);checkPNG(bytes,m);if(typeof s.sha256!=='string'||!HEX.test(s.sha256)||(await sha(bytes))!==s.sha256)fail('sample sha');samples.push({frame:s.frame,sha256:s.sha256,pngBytes:bytes});}
return{metadata:m,kind,samples};}
async function validatePacket(p,adapter,sha){if(!adapter||typeof adapter.validateSource!=='function'||typeof sha!=='function')fail('adapter/sha');exact(p,['version','kind','approved','fps','base','overlays'],'packet');if(p.version!==1||p.kind!=='moon-overlay-inspection-test'||p.approved!==false)fail('header');if(![24,25,30].includes(p.fps))fail('fps');if(!Array.isArray(p.overlays)||!isInt(p.overlays.length,1,8)||!dense(p.overlays,p.overlays.length))fail('overlay count');const budget={n:0},out=new Map(),base=await entry(p.base,'base',adapter,sha,budget);out.set(base.metadata.sha256,base);for(const o of p.overlays){const r=await entry(o,'overlay',adapter,sha,budget);if(out.has(r.metadata.sha256))fail('duplicate source sha');out.set(r.metadata.sha256,r);}return out;}
async function matchFiles(files,packetMap,sha){if(!Array.isArray(files)||!(packetMap instanceof Map)||typeof sha!=='function')fail('args');if(files.length<1||files.length>9||files.length!==packetMap.size)fail('file count');const out=new Map();
for(const f of files){const ok=typeof File!=='undefined'?f instanceof File:f&&typeof f.arrayBuffer==='function';if(!ok||typeof f.name!=='string'||!isInt(f.size,1,FILE_MAX))fail('bad file');const bytes=new Uint8Array(await f.arrayBuffer());if(bytes.length!==f.size)fail('file size changed');const h=await sha(bytes),e=packetMap.get(h);if(!e)fail('unexpected file hash');if(out.has(h))fail('duplicate file');if(f.size!==e.metadata.bytes)fail('size mismatch');if(!EXT[e.kind].test(f.name))fail('extension mismatch');out.set(h,f);}
for(const k of packetMap.keys())if(!out.has(k))fail('missing file');return out;}
return{parseJSON,validatePacket,matchFiles};});