/* Exact source renderer plan shape, isolated from the previous scene editors. */
(function(r,f){if(typeof module==='object'&&module.exports)module.exports=f(require('./beat-tracks'),require('./beat-grid'));else r.BeatCore=f(r.BeatTracks,r.BeatGrid)})(typeof self!=='undefined'?self:this,function(T,G){'use strict';
const need=(x,m)=>{if(!x)throw Error('BeatCore: '+m)},exact=(o,k)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x)),num=(x,l,h)=>typeof x==='number'&&Number.isFinite(x)&&x>=l&&x<=h,int=(x,l,h)=>Number.isSafeInteger(x)&&x>=l&&x<=h,dense=(a,n)=>Array.isArray(a)&&a.length===n&&Array.from({length:n},(_,i)=>Object.hasOwn(a,i)).every(Boolean),vec=(a,n,l,h)=>dense(a,n)&&a.every(x=>num(x,l,h)),hex=x=>typeof x==='string'&&/^#[a-fA-F0-9]{6}$/.test(x),copy=x=>JSON.parse(JSON.stringify(x));
const CAM=[[-1080,1080],[-85,85],[.3,50],[15,95],[-20,20],[-20,20],[-20,20]],OBJ=[[-20,20],[-20,20],[-20,20],[-3600,3600],[-3600,3600],[-3600,3600]];
function validateSource(p){
 need(exact(p,['width','height','fps','frames','samples','background','camera','lighting','objects']),'Expected plain direct 3D graphics plan; concert/pass/rig plans not supported');
 need(int(p.width,160,1920)&&int(p.height,90,1080)&&p.width%2===0&&p.height%2===0&&[24,25,30].includes(p.fps)&&int(p.frames,2,128)&&[1,2].includes(p.samples)&&p.width*p.height*p.samples*p.samples<=4000000&&p.width*p.height*p.samples*p.samples*p.frames<=850000000,'Resolution/frame budget (2–128 frames)');
 need(['lagoon','dusk'].includes(p.background)||hex(p.background),'Invalid background');
 const l=p.lighting;need(exact(l,['yaw','pitch','power','ambient','rim','shadows'])&&num(l.yaw,-360,360)&&num(l.pitch,0,90)&&['power','ambient','rim'].every(k=>num(l[k],0,2))&&typeof l.shadows==='boolean','Invalid lights');
 need(Array.isArray(p.objects)&&p.objects.length>=1&&p.objects.length<=32&&dense(p.objects,p.objects.length),'1–32 objects');T.sampleTrack(p.camera,p.frames,CAM);
 for(let o of p.objects){need(o&&Object.getPrototypeOf(o)===Object.prototype&&['sphere','box','cylinder','ring','mesh'].includes(o.shape),'Unsupported shape');
 let keys=['shape','size','color','keys',...(o.shape==='mesh'?['vertices','triangles']:[])];for(let k of ['shine','glow'])if(Object.hasOwn(o,k)){keys.push(k);need(num(o[k],0,1),'Invalid material');}
 need(exact(o,keys)&&vec(o.size,3,.005,8)&&hex(o.color),'Invalid object fields');
 if(o.shape==='mesh'){let v=o.vertices,f=o.triangles;need(Array.isArray(v)&&v.length>=3&&v.length<=512&&dense(v,v.length)&&v.every(p=>vec(p,3,-2,2))&&Array.isArray(f)&&f.length>=1&&f.length<=512&&dense(f,f.length),'Invalid mesh arrays');
 for(let a of f){need(dense(a,3)&&a.every(x=>int(x,0,v.length-1))&&new Set(a).size===3,'Invalid triangle');let x=v[a[0]],y=v[a[1]],z=v[a[2]],u=y.map((q,i)=>q-x[i]),w=z.map((q,i)=>q-x[i]);need(Math.hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0])>1e-8,'Degenerate triangle');}}
 T.sampleTrack(o.keys,p.frames,OBJ);}
 return p;}
function compile(source,request,hash){validateSource(source);let r=T.compile(source,request,hash,G);validateSource(r.plan);return r;}
function densePreview(source){validateSource(source);let p=copy(source);p.camera=T.sampleTrack(source.camera,source.frames,CAM);for(let i=0;i<p.objects.length;i++){p.objects[i].keys=T.sampleTrack(source.objects[i].keys,source.frames,OBJ);if(!Object.hasOwn(p.objects[i],'shine'))p.objects[i].shine=.32;if(!Object.hasOwn(p.objects[i],'glow'))p.objects[i].glow=0;}return p;}
return{validateSource,compile,densePreview,CAM,OBJ};});