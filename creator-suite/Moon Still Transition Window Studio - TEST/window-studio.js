// Source-linked transition-window integration, separate from the original choreography and blend studio.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./transition-window'),require('../Moon Still Transition Review - TEST/motion-continuity'),require('../Moon Still Cutout Choreography Studio - TEST/choreo-core'),require('../Moon Still Character Workshop v2 - TEST/still-core'),require('../Motion Studio - TEST/motion-core'));else root.WindowStudio=factory(root.TransitionWindow,root.MotionContinuity,root.Choreo,root.StillRig,root.MotionCore)})(typeof self!=='undefined'?self:this,function(W,K,C,S,M){'use strict';
const KIND='moon-still-transition-window-test-plan',need=(v,m)=>{if(!v)throw Error(m)},sha=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),copy=o=>JSON.parse(JSON.stringify(o)),verified=new WeakSet();
const exact=(o,ks)=>o&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===ks.length&&ks.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return d&&d.enumerable&&Object.hasOwn(d,'value');});
const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o)}return o};
function verify(recipe,rh,plan,ph){
 need(sha(rh)&&sha(ph),'Raw recipe and choreography SHA-256 required from exact bytes');
 // Clone before using any source data or returning a token; source bindings are immutable.
 const r=copy(recipe),p=copy(plan),original=C.compile(r,rh,p),transitions=original.transitions.map(x=>({frame:x.frame,outgoing:x.from,incoming:x.to}));
 const v=freeze({recipe:r,originalPlan:p,recipeSHA256:rh,originalPlanSHA256:ph,stillSHA256:r.sourceSHA256,original,context:{frames:original.frames,joints:S.ids.slice(),transitions}});verified.add(v);return v;
}
function candidateEnvelope(v,windows){need(verified.has(v),'Verify exact inputs first');return {schemaVersion:1,kind:KIND,approved:false,source:{recipeSHA256:v.recipeSHA256,originalPlanSHA256:v.originalPlanSHA256,stillSHA256:v.stillSHA256},fps:v.original.fps,frames:v.original.frames,windows};}
function poseMargin(recipe,p){const world=S.world(p,recipe.regions);let margin=Infinity;const add=(x,y,e)=>{need(Number.isFinite(x)&&Number.isFinite(y),'Invalid rig projection');margin=Math.min(margin,x-e,y-e,S.W-x-e,S.H-y-e)};
 for(const n of S.ids){const r=recipe.regions[n];for(const p of r.polygon)add(...M.transform(world[n],...p),1+(recipe.partition.underlap||0));const rad=recipe.partition.padRadii[n];if(rad)add(...M.transform(world[n],...r.pivot),rad+1);}return margin;}
function evaluate(v,plan){
 need(verified.has(v),'Verify exact inputs first');
 need(exact(plan,['schemaVersion','kind','approved','source','fps','frames','windows'])&&plan.schemaVersion===1&&plan.kind===KIND&&plan.approved===false,'Expected separate unapproved window plan');
 need(exact(plan.source,['recipeSHA256','originalPlanSHA256','stillSHA256'])&&plan.source.recipeSHA256===v.recipeSHA256&&plan.source.originalPlanSHA256===v.originalPlanSHA256&&plan.source.stillSHA256===v.stillSHA256&&plan.fps===v.original.fps&&plan.frames===v.original.frames,'Exact plan source or timing mismatch');
 const {original,recipe}=v;const r=W.apply({poses:original.poses,joints:S.ids.slice(),boundaries:v.context.transitions.map(t=>t.frame),windows:plan.windows});
 const all=['x','y',...S.ids],changes=[],margins=[],framesOutside=[];let worst=Infinity,worstFrame=0;
 for(let i=0;i<original.frames;i++){
  const a=original.poses[i],b=r.poses[i],selected=r.windows.find(w=>i>w.a&&i<w.z),changed=all.filter(k=>!Object.is(a[k],b[k]));
  need(changed.every(k=>selected&&selected.channels.includes(k)),'Unexpected change outside selected channels/anchor frame '+i);
  need(b.x>=-1&&b.x<=1&&b.y>=-.24&&b.y<=.1,'Root outside actual allowed bounds at frame '+i);
  for(const n of S.ids){const [lo,hi]=M.limits[n];need(b[n]>=lo&&b[n]<=hi,'Actual rig angle bound '+n+' at frame '+i);}
  const margin=poseMargin(recipe,b);margins.push(margin);if(margin<0)framesOutside.push(i);need(margin>=0||!changed.length,'Candidate artwork outside stage at frame '+i+'; choose a different window/strength');
  if(margin<worst){worst=margin;worstFrame=i;}if(changed.length)changes.push({frame:i,channels:changed});
 }
 need(eq(changes.map(x=>x.frame),r.changedFrames),'Window change audit inconsistent');
 const metrics=poses=>K.analyze({poses,fps:original.fps,width:S.W,height:S.H,joints:S.ids.slice(),segments:copy(original.segments)});
 return freeze({plan:copy(plan),poses:r.poses,report:{schemaVersion:1,kind:'moon-still-transition-window-review-test',approved:false,requiresReview:true,source:copy(plan.source),fps:plan.fps,frames:plan.frames,segments:copy(original.segments),windows:r.windows,changedFrames:r.changedFrames,changedRows:changes,untouchedFrameCount:plan.frames-r.changedFrames.length,originalWarnings:original.warnings.slice(),originalStageBounds:{worstMargin:original.bounds.worstMargin,worstFrame:original.bounds.worstFrame,framesOutside:original.bounds.framesOutside.slice()},candidateStageBounds:{worstMargin:+worst.toFixed(4),worstFrame,framesOutside},originalMeasurements:metrics(original.poses),candidateMeasurements:metrics(r.poses),method:r.method,limitations:['Local root position and joint-angle finite differences are not physical pixel/limb speeds. No camera or motion retiming.','Strict unchanged anchors, outside window and unselected channels. Original clip program, original artwork and FPS remain unchanged.','Convex window interpolation around artist-selected existing clip boundaries; not a quality score or an automatic correction.','Conservative contour and padding stage bounds, not a guarantee of seam quality. All decisions remain unapproved. No movie or installed changes.']}});
}
return Object.freeze({verify,candidateEnvelope,evaluate,KIND});});