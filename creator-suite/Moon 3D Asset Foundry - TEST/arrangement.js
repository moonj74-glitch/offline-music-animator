/* Vibe arrangement algorithm, adapted locally to exact XYZ rotation, floor elevation,
   dense fields and local bounded placement. No global placement state. */
(function(r,f){if(typeof module==='object'&&module.exports)module.exports=f();else r.AssetArrangement=f()})(typeof self!=='undefined'?self:this,function(){
'use strict';
const types=['crystal','lantern','pine','flower','rock','arch','twistedSpire','shell'],layouts=['row','ring','grove','cluster'],motions=['still','spin','bob','rock','orbit'];
const fields=['id','type','seed','variant','detail','color','pos','size','rot','motion','cycles','amount','shine','glow'];
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype, num=(x,l,h)=>typeof x==='number'&&Number.isFinite(x)&&x>=l&&x<=h, int=(x,l,h)=>num(x,l,h)&&Number.isInteger(x), dense=(x,n)=>Array.isArray(x)&&x.length===n&&Array.from({length:n},(_,i)=>Object.hasOwn(x,i)).every(Boolean), vec=(x,l,h)=>dense(x,3)&&x.every(v=>num(v,l,h)), col=x=>typeof x==='string'&&/^#[a-fA-F0-9]{6}$/.test(x), round=x=>Math.round(x*1000)/1000||0;
function rng(s){return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function validateInstances(a){let errors=[],seen=Object.create(null);if(!Array.isArray(a)||!int(a.length,1,12))return{ok:false,errors:['expected 1–12 assets']};
for(let i=0;i<a.length;i++){let p=a[i],add=m=>errors.push('asset '+(i+1)+': '+m);
if(!plain(p)||Object.keys(p).length!==fields.length||!fields.every(k=>Object.hasOwn(p,k))){add('invalid fields');continue}
if(typeof p.id!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(p.id)||seen[p.id])add('invalid or duplicate ID');else seen[p.id]=true;
if(!types.includes(p.type)||!int(p.seed,0,4294967295)||!int(p.variant,0,3)||!int(p.detail,1,4)||!col(p.color))add('invalid mesh options');
if(!vec(p.pos,-3.2,3.2)||!vec(p.size,.12,1.15)||!vec(p.rot,-180,180))add('invalid transform');
if(!motions.includes(p.motion)||!int(p.cycles,1,4)||!num(p.amount,0,.5)||!num(p.shine,0,1)||!num(p.glow,0,1))add('invalid motion or material');
}return{ok:errors.length===0,errors};}
function arrange(o){if(!plain(o)||Object.keys(o).sort().join()!=='count,detail,layout,motion,palette,seed,types')throw Error('Expected exact arrangement fields');
if(!Array.isArray(o.types)||!int(o.types.length,1,8)||!dense(o.types,o.types.length)||!o.types.every(t=>types.includes(t))||!Array.isArray(o.palette)||!int(o.palette.length,1,16)||!dense(o.palette,o.palette.length)||!o.palette.every(col)||!int(o.count,1,12)||!int(o.seed,0,4294967295)||!int(o.detail,1,4)||!layouts.includes(o.layout)||!motions.includes(o.motion))throw Error('Invalid arrangement options');
const R=rng(o.seed),points=[],n=o.count,spacing=n<=6?1.6:1.1,dim=Math.ceil(Math.sqrt(n)),step=1.6,nearest=([x,z])=>points.length?Math.min(...points.map(([a,b])=>Math.hypot(a-x,b-z))):Infinity;
for(let i=0;i<n;i++){let a;
if(o.layout==='ring'){let theta=i/n*2*Math.PI;let radius=n===1?0:n<=4?1.5:2.4;a=[radius*Math.cos(theta),radius*Math.sin(theta)];}
else if(o.layout==='row'){let cols=Math.min(n,5),rows=Math.ceil(n/cols);a=[(i%cols-(cols-1)/2)*1.45,(Math.floor(i/cols)-(rows-1)/2)*1.6];}
else if(o.layout==='grove'){a=[(i%dim-(dim-1)/2)*step+(R()-.5)*.24,(Math.floor(i/dim)-(Math.ceil(n/dim)-1)/2)*step+(R()-.5)*.24];}
else{let best=null,bd=-1;for(let tries=0;tries<60;tries++){let c=[(R()-.5)*5.6,(R()-.5)*5.6],d=nearest(c);if(d>=spacing){best=c;bd=d;break;}if(d>bd){best=c;bd=d;}}
if(bd<spacing){for(let x=-2.8;x<=2.801;x+=.7)for(let z=-2.8;z<=2.801;z+=.7){let d=nearest([x,z]);if(d>bd){best=[x,z];bd=d;}}}if(bd<spacing)throw Error('Unable to space cluster points');a=best;}
points.push(a);
}
const a=points.map(([x,z],i)=>{let t=o.types[i%o.types.length],s=(n>8?.32:.45)+R()*(n>8?.16:.22);return{id:'asset-'+(i+1),type:t,seed:Math.floor(R()*4294967296),variant:Math.floor(R()*4),detail:o.detail,color:o.palette[i%o.palette.length],pos:[round(x),0,round(z)],size:[round(s),round(Math.min(1.15,s*(t==='pine'||t==='twistedSpire'?1.5:1+R()*.35))),round(s)],rot:[0,round((R()-.5)*100),0],motion:o.motion,cycles:1+Math.floor(R()*2),amount:o.motion==='orbit'?.18:.25,shine:round(.25+R()*.35),glow:t==='lantern'?.18:0};});
const v=validateInstances(a);if(!v.ok)throw Error(v.errors.join('; '));return a;
}
return{types,layouts,motions,validateInstances,arrange};
});