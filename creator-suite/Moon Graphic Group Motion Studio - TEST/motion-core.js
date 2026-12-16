(function(root,factory){if(typeof module==='object'&&module.exports){let d='../Moon Foundry Music Motif Extension - TEST/';module.exports=factory(require('../Moon Graphic Group Workshop - TEST/group-core'),require(d+'project-core'),require(d+'motion'),require(d+'layout'),require(d+'motifs'));}else root.GroupMotionStudio=factory(root.GraphicGroupWorkshop,root.FoundryProject,root.GraphicMotion,root.GraphicLayout,root.MotifLib);})(typeof self!=='undefined'?self:this,function(G,P,A,L,M){
'use strict';
const KIND='moon-graphic-group-motion-test',FILES=['source','group','target','placement','base'],need=(v,m)=>{if(!v)throw Error(m)},eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),num=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const exact=(o,keys)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return d&&d.enumerable&&Object.hasOwn(d,'value');});
function dense(a,min,max){return Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&a.length>=min&&a.length<=max&&Reflect.ownKeys(a).length===a.length+1&&Array.from({length:a.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(a,String(i));return d&&d.enumerable&&Object.hasOwn(d,'value');}).every(Boolean);}
const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){for(let v of Object.values(o))freeze(v);Object.freeze(o);}return o;};
const verified=new WeakSet,prepareds=new WeakMap,utf=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}),enc=new TextEncoder();
const bytes=o=>enc.encode(JSON.stringify(o,null,2)+'\n'),sha=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(n=>n.toString(16).padStart(2,'0')).join('');
async function verifyBundle(raw){
 need(exact(raw,FILES),'Choose the five exact Group Workshop files');let files={};for(let n of FILES){need(raw[n] instanceof Uint8Array&&raw[n].length>0&&raw[n].length<=1000000,'Bounded JSON bytes required: '+n);files[n]=new Uint8Array(raw[n]);}
 let text={},h={};for(let n of FILES){h[n]=await sha(files[n]);text[n]=utf.decode(files[n]);}
 let result=G.apply(G.source(text.source),JSON.parse(text.group),G.source(text.target),JSON.parse(text.placement),{source:h.source,group:h.group,target:h.target});
 need(text.base===utf.decode(bytes(result.motionRecipe)),'Derived base differs from exact independently reconstructed Group Workshop motion bytes');
 let {project,motion}=G.source(text.base),ids=result.report.newLayers.map(l=>l.id),n=result.report.originalLayerCount;
 need(ids.length>=1&&ids.length<=16&&new Set(ids).size===ids.length&&eq(project.scene.layers.slice(n).map(l=>l.id),ids),'Invalid reconstructed Group Workshop membership');
 let v=freeze({hashes:h,project,motion,memberIds:ids,originalLayerCount:n,placementPivot:{x:result.report.placement.x,y:result.report.placement.y},sourceMembers:result.report.newLayers.map(l=>({layerId:l.id,sourceLayerId:l.sourceLayerId}))});
 verified.add(v);return v;
}
const neutral=Object.freeze({dx:0,dy:0,scale:1,rotation:0}),POSE=['dx','dy','scale','rotation'];
function poseAt(q,f){
 let k=q.keys,first=k[0],last=k[k.length-1];if(f<first.frame)return q.before==='hold'?first:neutral;if(f>last.frame)return q.after==='hold'?last:neutral;
 let i=0;while(i+1<k.length&&k[i+1].frame<=f)i++;let a=k[i];if(a.frame===f||a.ease==='hold')return a;let b=k[i+1],u=(f-a.frame)/(b.frame-a.frame);if(a.ease==='smooth')u=u*u*(3-2*u);let o={};for(let n of POSE)o[n]=a[n]+(b[n]-a[n])*u;return o;
}
function normalizedPlan(v,q){
 need(verified.has(v),'Reconstruct and verify the five-file bundle first');
 need(exact(q,['schemaVersion','kind','approved','inputs','fps','frames','pivot','before','after','keys'])&&q.schemaVersion===1&&q.kind===KIND&&q.approved===false,'Invalid motion plan envelope');
 need(exact(q.inputs,FILES)&&FILES.every(n=>q.inputs[n]===v.hashes[n])&&q.fps===v.motion.fps&&q.frames===v.motion.totalFrames,'Exact input SHA256 or timeline mismatch');
 let {width:w,height:h}=v.project.scene;
 need(exact(q.pivot,['x','y'])&&num(q.pivot.x,0,w)&&num(q.pivot.y,0,h),'Motion pivot must be on target canvas');
 need(['neutral','hold'].includes(q.before)&&['neutral','hold'].includes(q.after),'Explicit neutral/hold endpoint policy required');
 need(dense(q.keys,1,64),'Choose 1–64 dense group keys');let prev=-1;
 for(let [i,k] of q.keys.entries()){need(exact(k,['frame','dx','dy','scale','rotation','ease']),'Exact pose fields required at key '+i);need(Number.isInteger(k.frame)&&k.frame>=0&&k.frame<q.frames&&k.frame>prev,'Keys must use strictly ascending distinct clip frames');need(num(k.dx,-w,w)&&num(k.dy,-h,h)&&num(k.scale,.25,3)&&num(k.rotation,-360,360),'Pose outside offset/scale/rotation bounds at frame '+k.frame);need(['linear','smooth','hold'].includes(k.ease),'Invalid outgoing ease');prev=k.frame;}need(q.keys.at(-1).ease==='hold','Final key ease must be hold');
 return freeze(JSON.parse(JSON.stringify(q)));
}
function wrap(r){while(r>360)r-=360;while(r< -360)r+=360;return Object.is(r,-0)?0:r;}
function transform(m,p,k){
 let a=k.rotation%360,c=a===0?1:Math.cos(a*Math.PI/180),s=a===0?0:Math.sin(a*Math.PI/180),x=m.x-p.x,y=m.y-p.y;
 if(a===0&&k.scale===1)return{x:m.x+k.dx,y:m.y+k.dy,size:m.size,rotation:wrap(m.rotation+k.rotation)};
 return{x:p.x+k.dx+k.scale*(c*x-s*y),y:p.y+k.dy+k.scale*(s*x+c*y),size:m.size*k.scale,rotation:wrap(m.rotation+k.rotation)};
}
function compile(v,plan){
 let q=normalizedPlan(v,plan),{project,motion,memberIds}=v,scene=project.scene,idx=new Set(memberIds),rest=new Map(scene.layers.filter(l=>idx.has(l.id)).map(l=>[l.id,l.motif])),before=[],after=[],poseRows=[],changedFrames=0,changedLayerFrames=0,margin=Infinity;
 const w=scene.width,h=scene.height;
 for(let f=0;f<motion.totalFrames;f++){
   let base=A.animate(scene,{...motion,frame:f}),pose=poseAt(q,f),out=JSON.parse(JSON.stringify(base));let changed=0;
   for(let i=0;i<out.layers.length;i++){
     let l=out.layers[i],old=base.layers[i];need(l.id===old.id,'Layer order/identity changed');
     if(!idx.has(l.id)){need(eq(old,l),'Unrelated layer changed');continue;}
     let geo=transform(rest.get(l.id),q.pivot,pose);l.motif={...l.motif,...geo};let mv=M.validateMotif(l.motif);need(mv.valid,'Invalid group geometry '+l.id+' at frame '+f+': '+mv.errors.join('; '));
     let {x,y,size}=l.motif,r=1.1*size+2,m=Math.min(x-r,y-r,w-x-r,h-y-r);need(m>=0,'Conservative no-clipping margin failed for '+l.id+' at frame '+f);margin=Math.min(margin,m);
     let a={...old.motif},b={...l.motif};for(let n of ['x','y','size','rotation']){delete a[n];delete b[n];}need(eq({...old,motif:a},{...l,motif:b}),'Group non-transform data changed');
     if(!eq(old,l))changed++;
   }
   let valid=L.validateScene(out);need(valid.ok,'Invalid animated scene at frame '+f+': '+valid.errors.join('; '));
   if(changed){changedFrames++;changedLayerFrames+=changed;}
   before.push(JSON.stringify(base));after.push(JSON.stringify(out));poseRows.push({frame:f,dx:pose.dx,dy:pose.dy,scale:pose.scale,rotation:pose.rotation});
 }
 let report=freeze({schemaVersion:1,kind:'moon-graphic-group-motion-report-test',approved:false,inputs:v.hashes,fps:q.fps,frames:q.frames,memberIds:[...memberIds],sourceMembers:v.sourceMembers,originalLayerCount:v.originalLayerCount,totalLayerCount:scene.layers.length,pivot:q.pivot,before:q.before,after:q.after,keyCount:q.keys.length,framesValidated:q.frames,changedFrames,changedLayerFrames,minimumConservativeMarginPx:margin,originalLayerMotionPreserved:true,targetEnvironmentPreserved:true,scope:'Verified group geometry only; group rest shape overrides independent per-layer geometry throughout clip. Animated opacity and artwork fields remain from target.',boundsMethod:'1.1 × transformed motif size + 2 px conservative radius every frame',movieRendered:false});
 const prepared=Object.freeze({report,apply(base,f){need(Number.isInteger(f)&&f>=0&&f<before.length,'Frame outside verified timeline');need(JSON.stringify(base)===before[f],'Actual timed base scene differs from verified frame');return JSON.parse(after[f]);},pose(frame){need(Number.isInteger(frame)&&frame>=0&&frame<poseRows.length,'Frame outside verified timeline');return {...poseRows[frame]};}});
 prepareds.set(prepared,JSON.stringify({project,motion}));return{prepared,plan:q,report,markers:q.keys.map(k=>k.frame)};
}
function bound(pre,project,motion){return prepareds.get(pre)===JSON.stringify({project:P.normalize(project),motion});}
return Object.freeze({KIND,FILES:Object.freeze(FILES),verifyBundle,compile,bound,bytes,sha});
});