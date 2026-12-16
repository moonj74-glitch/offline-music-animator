/* Same scoped capture design as Group Motion's bridge-after.js: the prior Vibe bridge-before.js lets the SECOND load of the
   unchanged frame-engine.js render a validated camera scene; the first load stays the untouched baseline renderer. */
(function(){'use strict';const state=window.__beatBridge,orig=state&&state.origRenderer,cand=window.GraphicFrameRenderer;
if(!state||!cand||cand===orig)throw Error('second engine not captured');
window.GraphicFrameRenderer=orig;window.GraphicMotion=state.origMotion;delete window.__beatBridge;
function run(scope,fn){if(state.scope)throw Error('nested parallax scope');state.scope=scope;try{return fn();}finally{state.scope=null;}}
window.ParallaxBridge=Object.freeze({baseline(project,motion,part){return orig.createFrameRenderer(project,motion,part);},
 candidate(project,motion,part,prepared){if(!window.ParallaxStudio.bound(prepared,project,motion)||!Object.isFrozen(prepared)||prepared.report.frames!==motion.totalFrames||prepared.report.fps!==motion.fps)throw Error('Unbound parallax plan');
  const p=window.FoundryProject.normalize(project),m={...motion},scope={scene:JSON.stringify(p.scene),motion:m,prepared};const e=run(scope,()=>cand.createFrameRenderer(p,m,part));
  return Object.freeze({width:e.width,height:e.height,fps:e.fps,totalFrames:e.totalFrames,stats:e.stats,renderFrame(f){return run(scope,()=>e.renderFrame(f));}});}});
})();
