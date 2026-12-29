// Moon Still Cutout Choreography Studio - TEST. Source-bound 1-8 clip plans for an exact Still Workshop v2 recipe.
// Reuses MotionCore.build (sequence/blend/limits) and StillRig.validateRecipe/world (artist regions + pivots). No new anatomy.
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('../Motion Studio - TEST/motion-core'),require('../Moon Still Character Workshop v2 - TEST/still-core'));else root.Choreo=factory(root.MotionCore,root.StillRig)})(typeof self!=='undefined'?self:this,function(M,S){'use strict';
const KIND='moon-still-cutout-choreography-test-plan',W=M.W,H=M.H,ids=S.ids;
const need=(q,m)=>{if(!q)throw Error(m)},exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&Object.keys(o).every(k=>ks.includes(k));
const milli=x=>typeof x==='number'&&Number.isFinite(x)&&Math.round(x*1000)/1000===x; // plan numbers limited to 3 decimals so written directions round-trip exactly
const CLIP_KEYS=['action','seconds','strength','repeats','mirror','travel','style'];
const NUM=/^-?\d{1,3}(?:\.\d{1,3})?$/,BANNED=/\b(not|no|never|don'?t|do not|without|forever|until|keep|loop|looping|endless|always|continuously|infinite|or|then|maybe|random|some|few|several)\b/i;

// Strict grammar, one clause per action, clauses separated by ';':
//   <action> for <N> second(s) [, <K> times] [, energy <E>] [, soft|natural|snappy] [, mirrored] [, travel <T>]
function parseDirections(text){
 need(typeof text==='string'&&text.length<=1200,'Directions must be text of at most 1200 characters');
 let t=text.trim().replace(/\.$/,'');need(t,'Write at least one direction, e.g. "wave for 2 seconds"');
 const bad=t.match(BANNED);need(!bad,'Unsupported or unbounded wording ("'+bad?.[0]+'"). Use explicit actions and seconds only');
 const parts=t.split(';').map(s=>s.trim());if(parts.at(-1)==='')parts.pop();
 need(parts.length>=1&&parts.length<=8,'Use 1–8 clauses separated by ";"');
 return parts.map((p,i)=>{const at='Clause '+(i+1)+' ("'+p+'"): ';need(p,at+'empty clause');
  const segs=p.split(',').map(s=>s.trim().toLowerCase().replace(/\s+/g,' '));
  const head=segs[0].match(/^([a-z]+) for (\S+) seconds?$/);
  need(head,at+(/\band\b/.test(segs[0])?'one action per clause; separate actions with ";"':'expected "<action> for <N> seconds"'));
  need(Object.hasOwn(M.actions,head[1]),at+'unknown action "'+head[1]+'". Supported: '+Object.keys(M.actions).join(', '));
  need(NUM.test(head[2]),at+'seconds must be a plain number');
  const c={...M.defaultClip(head[1]),seconds:+head[2]},seen=new Set(),once=k=>{need(!seen.has(k),at+'"'+k+'" given twice');seen.add(k)};
  for(const s of segs.slice(1)){let m;
   if((m=s.match(/^(\S+) times?$/))){once('times');need(/^\d{1,2}$/.test(m[1]),at+'times must be a whole number');c.repeats=+m[1];}
   else if((m=s.match(/^energy (\S+)$/))){once('energy');need(NUM.test(m[1]),at+'energy must be a plain number');c.strength=+m[1];}
   else if(M.styles.includes(s)){once('style');c.style=s;}
   else if(s==='mirrored'){once('mirrored');c.mirror=true;}
   else if((m=s.match(/^travel (\S+)$/))){once('travel');need(NUM.test(m[1]),at+'travel must be a plain signed number');c.travel=+m[1];}
   else need(false,at+'unrecognised modifier "'+s+'"');}
  checkClip(c,at);return c;});
}
function checkClip(c,at=''){need(exact(c,CLIP_KEYS)&&Object.hasOwn(M.actions,c.action)&&milli(c.seconds)&&c.seconds>=.5&&c.seconds<=8&&milli(c.strength)&&c.strength>=0&&c.strength<=1.4&&Number.isInteger(c.repeats)&&c.repeats>=1&&c.repeats<=8&&typeof c.mirror==='boolean'&&milli(c.travel)&&Math.abs(c.travel)<=.18&&M.styles.includes(c.style),at+'clip out of bounds (seconds .5–8, energy 0–1.4, times 1–8, travel ±.18, at most 3 decimals)');}
const formatClip=c=>[c.action+' for '+c.seconds+' second'+(c.seconds===1?'':'s'),c.repeats+' time'+(c.repeats===1?'':'s'),'energy '+c.strength,c.style,...(c.mirror?['mirrored']:[]),...(c.travel?['travel '+c.travel]:[])].join(', ');
const formatDirections=clips=>clips.map(formatClip).join('; ');

function makePlan(recipeSHA,recipe,clips,fps,blend){return {schemaVersion:1,kind:KIND,approved:false,source:{recipeSHA256:recipeSHA,stillSHA256:recipe.sourceSHA256,recipeSchemaVersion:2},fps,blend,directions:formatDirections(clips),clips:clips.map(c=>({...c}))};}
function validatePlan(plan){need(exact(plan,['schemaVersion','kind','approved','source','fps','blend','directions','clips'])&&plan.schemaVersion===1&&plan.kind===KIND&&plan.approved===false,'Expected an exact unapproved choreography plan');
 need(exact(plan.source,['recipeSHA256','stillSHA256','recipeSchemaVersion'])&&/^[a-f0-9]{64}$/.test(plan.source.recipeSHA256)&&/^[a-f0-9]{64}$/.test(plan.source.stillSHA256)&&plan.source.recipeSchemaVersion===2,'Invalid source binding');
 need([24,25,30].includes(plan.fps),'FPS must be explicitly 24, 25 or 30');need(milli(plan.blend)&&plan.blend>=0&&plan.blend<=.75,'Blend must be 0–0.75 seconds');
 need(Array.isArray(plan.clips)&&plan.clips.length>=1&&plan.clips.length<=8,'Use 1–8 clips');plan.clips.forEach((c,i)=>checkClip(c,'Clip '+(i+1)+': '));
 need(plan.directions===formatDirections(plan.clips),'Directions text does not match the clip list exactly');}

// recipeSHA must be computed by the caller from the exact raw recipe bytes.
function compile(recipe,recipeSHA,plan){
 need(recipe?.schemaVersion===2,'Only exact Still Workshop v2 recipes are accepted');S.validateRecipe(recipe);validatePlan(plan);
 need(plan.source.recipeSHA256===recipeSHA,'Plan is bound to a different recipe (SHA mismatch)');need(plan.source.stillSHA256===recipe.sourceSHA256,'Plan still SHA does not match recipe');
 const program={version:1,fps:plan.fps,loop:false,blend:plan.blend,clips:plan.clips,overrides:[],art:M.defaultProgram().art};
 const r=M.build(program),regions=recipe.regions;
 for(const n of ids){const p=regions[n].pivot;r.rig.nodes[n].pivot=[p[0]/W,p[1]/H];}// artist pivots, exactly as StillRig.build does
 // Conservative per-layer extent: artist contour vertices (+1px antialias, +1px if tucked under), plus a circle (pad radius + 1px antialias) about the pivot for joint-copy pixels.
 const pad=recipe.partition.padRadii,rim=1+(recipe.partition.underlap||0),perFrame=[],outside=[];let worst=Infinity,worstFrame=0;
 r.poses.forEach((pose,f)=>{const m=S.world(pose,regions);let lo=[Infinity,Infinity],hi=[-Infinity,-Infinity];
  const add=(x,y,e)=>{lo=[Math.min(lo[0],x-e),Math.min(lo[1],y-e)];hi=[Math.max(hi[0],x+e),Math.max(hi[1],y+e)]};
  for(const n of ids){for(const v of regions[n].polygon)add(...M.transform(m[n],...v),rim);if(pad[n])add(...M.transform(m[n],...regions[n].pivot),pad[n]+1);}
  const margin=Math.min(lo[0],lo[1],W-hi[0],H-hi[1]);perFrame.push(margin);if(margin<0)outside.push(f);if(margin<worst){worst=margin;worstFrame=f;}});
 const cap=Math.round(plan.blend*plan.fps),transitions=r.segments.slice(1).map((s,i)=>({from:r.segments[i].action,to:s.action,frame:s.start,blendFrames:Math.min(cap,s.end-s.start-1)}));
 const warnings=r.warnings.filter(w=>!w.includes('stage edge'));// MotionCore's edge check uses its sample bounds; replaced by artist-contour bounds below
 if(outside.length)warnings.push(outside.length+' frames place artwork beyond the stage (first frame '+outside[0]+', worst margin '+worst.toFixed(2)+'px). Reduce travel/energy.');
 if(recipe.report.uncovered)warnings.push(recipe.report.uncovered+' foreground pixels in the recipe belong to no region and are omitted from cut-out layers.');
 warnings.push('Flat cutout motion only: pieces rotate about artist pivots; overlaps or gaps at joints must be reviewed visually.');
 return {frames:r.frames,fps:r.fps,poses:r.poses,segments:r.segments,transitions,clamps:r.clamps,rig:r.rig,bounds:{worstMargin:+worst.toFixed(4),worstFrame,framesOutside:outside,perFrame},warnings};}

// Scene project for the pinned renderer, derived from the v2 stage project so plate/layer wiring is identical.
function sceneProject(stagedProject,compiled){need(stagedProject?.scenes?.length===1&&stagedProject.scenes[0].id==='still-workshop','Unexpected staged project');const p=JSON.parse(JSON.stringify(stagedProject));p.frames=compiled.frames;p.fps=compiled.fps;p.scenes[0].id='still-choreography';p.scenes[0].rig=compiled.rig;return p;}
return {KIND,parseDirections,formatDirections,makePlan,validatePlan,compile,sceneProject};});
