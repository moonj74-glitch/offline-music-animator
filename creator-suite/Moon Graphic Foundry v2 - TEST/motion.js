(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./layout'));else root.GraphicMotion=factory(root.GraphicLayout);}(typeof self!=='undefined'?self:this,function(Layout){'use strict';var modes=['still','float','orbit','pulse','twinkle','wave','spin'],TAU=Math.PI*2;
function fail(m){throw TypeError('GraphicMotion: '+m);}
function num(v,lo,hi,n){if(typeof v!=='number'||!isFinite(v)||v<lo||v>hi)fail(n+' must be a number in '+lo+'..'+hi);}
function int(v,lo,hi,n){num(v,lo,hi,n);if(Math.floor(v)!==v)fail(n+' must be an integer');}
function clamp(v,lo,hi){return v<lo?lo:v>hi?hi:v;}
function phase(seed,id,salt){var h=2166136261,s=seed+':'+salt+':'+id;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return(h/4294967296)*TAU;}
function d(t,k,p){return Math.sin(TAU*k*t+p)-Math.sin(p);}
function wrapDeg(r){while(r>360)r-=720;while(r< -360)r+=720;return r;}
function validate(s){var q=Layout.validateScene(s);if(!q.ok)fail(q.errors.join('; '));}
function animate(scene,opt){validate(scene);var keys=['frame','fps','totalFrames','mode','strength','seed'];if(!opt||typeof opt!=='object'||Array.isArray(opt)||Object.getPrototypeOf(opt)!==Object.prototype||Object.keys(opt).length!==keys.length||!Object.keys(opt).every(k=>keys.includes(k)))fail('exact options required');if(!modes.includes(opt.mode))fail('unknown mode');if(![24,25,30].includes(opt.fps))fail('fps must be 24,25,30');int(opt.totalFrames,2,240,'totalFrames');int(opt.frame,0,opt.totalFrames-1,'frame');num(opt.strength,0,1,'strength');int(opt.seed,0,4294967295,'seed');var out=JSON.parse(JSON.stringify(scene)),last=opt.totalFrames-1;if(opt.mode==='still'||opt.frame===0||opt.frame===last||opt.strength===0)return out;var t=opt.frame/last,s=opt.strength;
out.layers.forEach(function(L){if(!L.visible)return;var m=L.motif,p=phase(opt.seed,L.id,'a'),q=phase(opt.seed,L.id,'b');switch(opt.mode){case 'float':m.y+=24*s*d(t,1,p);m.x+=8*s*d(t,2,q);break;case 'orbit':m.x+=40*s*(Math.cos(TAU*t+p)-Math.cos(p));m.y+=40*s*d(t,1,p);break;case 'pulse':m.size*=1+.1*s*d(t,1,p);break;case 'twinkle':m.opacity*=1+.25*s*d(t,2,p);break;case 'wave':m.y+=30*s*d(t,1,p+m.x/200);m.rotation+=10*s*d(t,1,q);break;case 'spin':m.rotation+=360*Math.max(1,Math.round(3*s))*t;break;}m.x=clamp(m.x,-2000,2000);m.y=clamp(m.y,-2000,2000);m.size=clamp(m.size,16,900);m.opacity=clamp(m.opacity,0,1);m.rotation=wrapDeg(m.rotation);});validate(out);return out;}
return{modes,animate};
}));
