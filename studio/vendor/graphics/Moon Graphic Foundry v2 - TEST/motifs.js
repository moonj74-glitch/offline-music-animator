(function(root,factory){var m=factory();if(typeof module==='object'&&module.exports)module.exports=m;else root.MotifLib=m;})(typeof self!=='undefined'?self:this,function(){
'use strict';
var types=['star','moon','sun','cloud','tree','flower','leaf','snowflake','butterfly','lantern','planet','musicNote','crystal','wave','comet','heart'];
var KEYS=['type','x','y','size','rotation','opacity','palette','seed','variant','detail'];
function rng(s){return function(){s=(s+0x6D2B79F5)>>>0;var t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function validateMotif(s){var e=[];if(!s||typeof s!=='object'||Array.isArray(s))return{valid:false,errors:['spec must be a plain object']};var pr=Object.getPrototypeOf(s);if(pr!==Object.prototype&&pr!==null)return{valid:false,errors:['spec must be a plain object']};var ks=Object.keys(s);ks.forEach(function(k){if(KEYS.indexOf(k)<0)e.push('unknown key '+k);});KEYS.forEach(function(k){if(!Object.prototype.hasOwnProperty.call(s,k))e.push('missing key '+k);});if(e.length)return{valid:false,errors:e};function num(k,a,b){if(typeof s[k]!=='number'||!isFinite(s[k])||s[k]<a||s[k]>b)e.push(k+' out of range');}function int(k,a,b){if(!Number.isInteger(s[k])||s[k]<a||s[k]>b)e.push(k+' must be integer '+a+'..'+b);}
if(types.indexOf(s.type)<0)e.push('bad type');num('x',-2000,2000);num('y',-2000,2000);num('size',16,900);num('rotation',-360,360);num('opacity',0,1);if(!Array.isArray(s.palette)||s.palette.length!==5||!Array.from(s.palette).every(function(c){return typeof c==='string'&&/^#[0-9a-fA-F]{6}$/.test(c);}))e.push('palette must be five #rrggbb');int('seed',0,4294967295);int('variant',0,3);int('detail',1,5);return{valid:e.length===0,errors:e};}
function drawMotif(c,s){
var vr=validateMotif(s);if(!vr.valid)throw new Error('Invalid motif: '+vr.errors.join('; '));
var p=s.palette,r=rng(s.seed),v=s.variant,d=s.detail,i,a,n,k,PI=Math.PI;
function fl(f){if(f){c.fillStyle=f;c.fill();}}
function st(col,w){c.strokeStyle=col;c.lineWidth=w;c.stroke();}
function E(x,y,rx,ry,f,rot){c.beginPath();c.ellipse(x,y,rx,ry,rot||0,0,2*PI);fl(f);}
function path(pts,close){c.beginPath();pts.forEach(function(q,j){j?c.lineTo(q[0],q[1]):c.moveTo(q[0],q[1]);});if(close)c.closePath();}
function P(pts,f){path(pts,true);fl(f);}
function L(pts,col,w){path(pts,false);st(col,w);}
function R(x,y,w,h,f){P([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],f);}
function SP(n,ro,ri,o){var q=[];for(var j=0;j<2*n;j++){var t=o+j*PI/n,rr=j%2?ri:ro;q.push([Math.cos(t)*rr,Math.sin(t)*rr]);}return q;}
function RG(x,y,rr,a,b){var g=c.createRadialGradient(x,y,0,x,y,rr);g.addColorStop(0,a);g.addColorStop(1,b);return g;}
function LG(x0,y0,x1,y1,a,b){var g=c.createLinearGradient(x0,y0,x1,y1);g.addColorStop(0,a);g.addColorStop(1,b);return g;}
c.save();try{
c.globalAlpha*=s.opacity;c.globalCompositeOperation='source-over';
c.translate(s.x,s.y);var sc=s.size/2;c.scale(sc,sc);c.rotate(s.rotation*PI/180);
c.lineJoin='round';c.lineCap='round';c.setLineDash([]);
switch(s.type){
case 'star':
n=5+v;P(SP(n,0.95,0.38+0.04*d+r()*0.05,-PI/2),RG(0,0,0.95,p[0],p[1]));st(p[2],0.04);
if(d>2)P(SP(n,0.4,0.18,-PI/2),p[3]);break;
case 'moon':
c.save();try{E(0,0,0.9,0.9,null);c.clip();c.beginPath();c.ellipse(0,0,0.9,0.9,0,0,2*PI);c.ellipse(0.3+0.1*v,-0.15,0.75,0.75,0,0,2*PI);c.fillStyle=RG(-0.3,0,0.9,p[0],p[1]);c.fill('evenodd');}finally{c.restore();}
for(i=0;i<d;i++)E(-0.6+r()*0.25,-0.4+r()*0.8,0.04+r()*0.06,0.04+r()*0.06,p[2]);break;
case 'sun':
n=8+2*d;for(i=0;i<n;i++){a=i*2*PI/n;k=(i%2||v===1)?0.95:0.8;if(v===2)P([[Math.cos(a-0.12)*0.55,Math.sin(a-0.12)*0.55],[Math.cos(a)*k,Math.sin(a)*k],[Math.cos(a+0.12)*0.55,Math.sin(a+0.12)*0.55]],p[1]);else L([[Math.cos(a)*0.62,Math.sin(a)*0.62],[Math.cos(a)*k,Math.sin(a)*k]],p[1],0.07);}
E(0,0,0.55,0.55,RG(-0.15,-0.15,0.6,p[0],p[2]));if(v===3){E(-0.18,-0.1,0.05,0.07,p[4]);E(0.18,-0.1,0.05,0.07,p[4]);c.beginPath();c.arc(0,0.05,0.22,0.3,PI-0.3);st(p[4],0.04);}break;
case 'cloud':
n=3+v;for(i=0;i<n;i++){var cx=-0.6+1.2*i/(n-1);E(cx,-0.05-r()*0.2,0.28+r()*0.12,0.28+r()*0.12,i%2?p[0]:p[1]);}E(0,0.15,0.9,0.28,p[0]);for(i=0;i<d-1;i++)L([[-0.5+0.25*i,0.55],[-0.55+0.25*i,0.8]],p[2],0.05);break;
case 'tree':
R(-0.1,0.3,0.2,0.65,p[3]);if(v%2===0){n=d+1;for(i=0;i<n;i++){var ty=-0.95+i*1.25/n,w=0.35+0.55*(i+1)/n;P([[0,ty],[w,ty+0.6],[-w,ty+0.6]],i%2?p[1]:p[0]);}}else{for(i=0;i<3+d;i++)E((r()-0.5)*0.9,-0.3+(r()-0.5)*0.7,0.3+r()*0.15,0.3+r()*0.15,i%2?p[1]:p[0]);if(v===3)for(i=0;i<d;i++)E((r()-0.5)*0.9,-0.3+(r()-0.5)*0.7,0.06,0.06,p[4]);}break;
case 'flower':
n=5+v+(d>3?2:0);for(i=0;i<n;i++){a=i*2*PI/n+r()*0.1;E(Math.cos(a)*0.5,Math.sin(a)*0.5,0.42,0.2,i%2&&d>1?p[1]:p[0],a);}E(0,0,0.28,0.28,RG(0,0,0.28,p[2],p[3]));for(i=0;i<d;i++){a=r()*2*PI;E(Math.cos(a)*0.14,Math.sin(a)*0.14,0.03,0.03,p[4]);}break;
case 'leaf':
k=0.35+0.1*v;c.beginPath();c.moveTo(0,-0.95);c.quadraticCurveTo(k*2,0,0,0.75);c.quadraticCurveTo(-k*2,0,0,-0.95);fl(LG(0,-1,0,1,p[0],p[1]));st(p[2],0.03);L([[0,-0.85],[0,0.95]],p[2],0.04);for(i=1;i<=d+1;i++){var ly=-0.8+i*1.4/(d+2);L([[0,ly+0.15],[k*0.8,ly-0.05]],p[2],0.025);L([[0,ly+0.15],[-k*0.8,ly-0.05]],p[2],0.025);}break;
case 'snowflake':
for(i=0;i<6;i++){c.save();try{c.rotate(i*PI/3);L([[0,0],[0,-0.92]],p[0],0.07);for(k=1;k<=Math.min(d,4);k++){var by=-0.92*k/(Math.min(d,4)+1),bl=0.12+0.08*((k+v)%3);L([[-bl,by-bl],[0,by],[bl,by-bl]],p[1],0.05);}}finally{c.restore();}}E(0,0,0.12,0.12,v>1?p[2]:p[0]);break;
case 'butterfly':
for(k=-1;k<=1;k+=2){E(k*0.45,-0.3,0.45,0.38+0.05*v,p[0],k*0.4);E(k*0.35,0.35,0.3,0.28,p[1],-k*0.5);for(i=0;i<d;i++)E(k*(0.3+r()*0.35),-0.5+r()*0.9,0.05+r()*0.04,0.05,p[2]);}
E(0,0,0.07,0.55,p[3]);L([[0,-0.5],[-0.25,-0.92]],p[3],0.03);L([[0,-0.5],[0.25,-0.92]],p[3],0.03);break;
case 'lantern':
L([[0,-0.95],[0,-0.75]],p[3],0.04);R(-0.3,-0.78,0.6,0.12,p[3]);R(-0.3,0.62,0.6,0.12,p[3]);E(0,0,0.55+0.08*v,0.66,RG(0,0,0.7,p[0],p[1]));for(i=1;i<=d;i++){k=(i/(d+1)*2-1)*(0.55+0.08*v);c.beginPath();c.ellipse(0,0,Math.max(0.005,Math.abs(k)),0.66,0,0,2*PI);st(p[2],0.025);}L([[0,0.74],[0,0.95]],p[4],0.05);break;
case 'planet':
E(0,0,0.55,0.55,RG(-0.2,-0.2,0.6,p[0],p[1]));c.save();try{E(0,0,0.55,0.55,null);c.clip();for(i=0;i<d;i++)R(-0.6,-0.4+i*0.8/d,1.2,0.05,p[2]);}finally{c.restore();}
if(v!==1){c.beginPath();c.ellipse(0,0,0.95,0.25,-0.3,-0.05,PI+0.05);st(p[3],0.06);}if(v>1)E(0.75,-0.65,0.1,0.1,p[4]);break;
case 'musicNote':
var nh=function(x,y){E(x,y,0.22,0.15,p[0],-0.4);L([[x+0.19,y-0.05],[x+0.19,-0.85]],p[0],0.06);};
if(v%2===0){nh(-0.1,0.6);c.beginPath();c.moveTo(0.09,-0.85);c.quadraticCurveTo(0.5,-0.55,0.4,-0.2);st(p[1],0.06);}else{nh(-0.5,0.6);nh(0.3,0.5);P([[-0.31,-0.85],[0.49,-0.95],[0.49,-0.8],[-0.31,-0.7]],p[1]);}
for(i=0;i<d-1;i++)E(-0.8+r()*1.6,-0.9+r()*0.4,0.03,0.03,p[2]);break;
case 'crystal':
var w2=0.35+0.08*v;P([[0,-0.95],[w2,-0.5],[w2,0.5],[0,0.95],[-w2,0.5],[-w2,-0.5]],LG(-w2,0,w2,0,p[0],p[1]));st(p[2],0.03);L([[0,-0.95],[0,0.95]],p[2],0.02);for(i=0;i<d;i++){k=-0.5+i/(Math.max(d-1,1));L([[-w2,k],[0,k+0.15],[w2,k]],p[3],0.02);}break;
case 'wave':
for(i=0;i<d+1;i++){var wy=-0.6+i*1.2/(d+1)+0.1,amp=0.12+0.04*v;c.beginPath();c.moveTo(-0.95,wy);for(k=0;k<4;k++)c.quadraticCurveTo(-0.95+(k+0.5)*0.475,wy+(k%2?amp:-amp),-0.95+(k+1)*0.475,wy);st(p[i%3],0.07);}break;
case 'comet':
k=0.25+0.04*v;P([[0.4-k*0.6,0.4-k],[-0.95,-0.95],[0.4+k,0.4-k*0.4]],LG(0.4,0.4,-0.9,-0.9,p[1],'rgba(0,0,0,0)'));for(i=0;i<d;i++)E(-0.3+r()*0.6,-0.3+r()*0.6,0.025,0.025,p[3]);E(0.4,0.4,k*1.25,k*1.25,RG(0.4,0.4,k*1.25,p[0],p[2]));break;
case 'heart':
c.beginPath();c.moveTo(0,0.85);c.bezierCurveTo(-1.3,0,-0.6,-1.05,0,-0.45);c.bezierCurveTo(0.6,-1.05,1.3,0,0,0.85);fl(RG(-0.2,-0.3,1,p[0],p[1]));st(p[2],0.04);if(v===1)E(-0.35,-0.35,0.12,0.08,p[4],-0.6);if(v>1)for(i=0;i<d;i++)E(-0.4+r()*0.8,-0.3+r()*0.6,0.04,0.04,p[v===2?3:4]);break;
}
}finally{c.restore();}
}
return{types:types.slice(),drawMotif:drawMotif,validateMotif:validateMotif};
});
