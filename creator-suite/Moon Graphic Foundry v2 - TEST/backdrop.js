(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.BackdropEngine=factory();})(typeof self!=='undefined'?self:this,function(){
'use strict';
var styles=['nightSky','winterFog','forest','ocean','sunset','stage','abstract'];
var KEYS=['style','width','height','palette','seed','detail','depth'];
function fail(m){throw new Error('Invalid backdrop: '+m);}
function validateBackdrop(s){
if(!s||typeof s!=='object'||Array.isArray(s)||Object.getPrototypeOf(s)!==Object.prototype)fail('spec must be plain object');
Object.keys(s).forEach(function(k){if(KEYS.indexOf(k)<0)fail('unknown key '+k);});
KEYS.forEach(function(k){if(!Object.prototype.hasOwnProperty.call(s,k))fail('missing '+k);});
if(styles.indexOf(s.style)<0)fail('style');
['width','height'].forEach(function(k){var v=s[k];if(!Number.isInteger(v)||v<320||v>1920)fail(k);});
if(s.width*s.height>2100000)fail('pixel count');
if(!Array.isArray(s.palette)||s.palette.length!==5)fail('palette length');
Array.from(s.palette).forEach(function(c){if(typeof c!=='string'||!/^#[0-9a-fA-F]{6}$/.test(c))fail('palette color');});
if(!Number.isInteger(s.seed)||s.seed<0||s.seed>4294967295)fail('seed');
if(!Number.isInteger(s.detail)||s.detail<1||s.detail>5)fail('detail');
if(typeof s.depth!=='number'||!isFinite(s.depth)||s.depth<0||s.depth>1)fail('depth');
return true;}
function rng(seed){var a=seed>>>0;return function(){a=(a+0x6D2B79F5)>>>0;var t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
function rgba(h,a){var n=parseInt(h.slice(1),16);return'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')';}
function drawBackdrop(ctx,s){
validateBackdrop(s);
var W=s.width,H=s.height,P=s.palette,R=rng(s.seed),D=s.detail,Z=s.depth,c=ctx;
function X(v){return v*W;}function Y(v){return v*H;}
function lin(y0,y1,stops){var g=c.createLinearGradient(0,Y(y0),0,Y(y1));stops.forEach(function(t){g.addColorStop(t[0],t[1]);});return g;}
function rect(f,x,y,w,h){c.fillStyle=f;c.fillRect(X(x),Y(y),X(w),Y(h));}
function glow(x,y,r,col,a){var g=c.createRadialGradient(X(x),Y(y),0,X(x),Y(y),X(r));g.addColorStop(0,rgba(col,a));g.addColorStop(1,rgba(col,0));c.fillStyle=g;c.fillRect(0,0,W,H);}
function poly(pts,f){c.beginPath();c.moveTo(X(pts[0][0]),Y(pts[0][1]));for(var i=1;i<pts.length;i++)c.lineTo(X(pts[i][0]),Y(pts[i][1]));c.closePath();c.fillStyle=f;c.fill();}
function hill(base,amp,rough,f){var n=8+D*8,pts=[[0,1]],ph=R()*6.28;for(var i=0;i<=n;i++){var t=i/n;pts.push([t,base-amp*(0.5+0.5*Math.sin(t*6.28*rough+ph))-amp*0.4*(R()-0.5)]);}pts.push([1,1]);poly(pts,f);}
function peaks(base,amp,f){var n=3+D*2,pts=[[0,1],[0,base]];for(var i=0;i<n;i++){var x=(i+0.5)/n+(R()-0.5)*0.08;pts.push([x-0.5/n,base-amp*R()*0.3],[x,base-amp*(0.6+0.4*R())]);}pts.push([1,base],[1,1]);poly(pts,f);}
function tree(x,b,h,f){var w=h*0.28*H/W;poly([[x,b-h],[x-w,b],[x+w,b]],f);rect(f,x-w*0.12,b,w*0.24,h*0.06);}
function circle(x,y,r,f){c.beginPath();c.arc(X(x),Y(y),Math.max(0.5,X(r)),0,6.2832);c.fillStyle=f;c.fill();}
function fog(y,h,col,a){rect(lin(y,y+h,[[0,rgba(col,0)],[0.5,rgba(col,a)],[1,rgba(col,0)]]),0,y,1,h);}
var i,k,n;c.save();
try{
c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';c.beginPath();c.rect(0,0,W,H);c.clip();
c.fillStyle=P[0];c.fillRect(0,0,W,H);
switch(s.style){
case'nightSky':
rect(lin(0,1,[[0,P[0]],[0.7,P[1]],[1,P[2]]]),0,0,1,1);
n=80+D*120;for(i=0;i<n;i++){circle(R(),R()*0.75,0.0004+R()*0.0012*D/3,rgba(P[4],0.3+R()*0.7));}
var mx=0.65+R()*0.2,my=0.18+R()*0.1;glow(mx,my,0.2+Z*0.15,P[4],0.35);circle(mx,my,0.045,P[4]);circle(mx+0.015,my-0.01,0.04,rgba(P[1],0.85));
hill(0.82,0.12,1.3,rgba(P[2],0.9));hill(0.92,0.08,2.1,P[0]);break;
case'winterFog':
rect(lin(0,1,[[0,P[3]],[1,P[4]]]),0,0,1,1);glow(0.3,0.25,0.4,'#ffffff',0.25);
n=2+D;for(k=0;k<n;k++){var b=0.55+k*(0.4/n),a=0.25+0.6*(k/n);for(i=0;i<6+D*4;i++)tree(R(),b+R()*0.05,0.12+R()*0.12*(1+Z),rgba(P[k%2?0:1],a));fog(b-0.1,0.25,P[4],0.4+Z*0.4);}
for(i=0;i<D*60;i++)circle(R(),R(),0.001+R()*0.002,'rgba(255,255,255,0.6)');break;
case'forest':
rect(lin(0,1,[[0,P[3]],[0.6,P[2]],[1,P[0]]]),0,0,1,1);glow(0.5,0.35,0.5,P[4],0.3+Z*0.3);
n=3+D;for(k=0;k<n;k++){var fb=0.6+k*0.4/n,sc=0.15+k*0.08*(1+Z);for(i=0;i<5+D*3+k*2;i++)tree(R(),fb+R()*0.04,sc*(0.7+R()*0.6),rgba(k%2?P[1]:P[0],0.5+0.5*k/n));fog(fb-0.05,0.12,P[3],0.2*(1-k/n));}
for(i=0;i<D*5;i++){c.globalAlpha=0.08;poly([[0.4+R()*0.2,0],[0.45+R()*0.1,0],[R(),1],[R(),1]],P[4]);}c.globalAlpha=1;break;
case'ocean':
rect(lin(0,0.5,[[0,P[0]],[1,P[3]]]),0,0,1,0.5);rect(lin(0.5,1,[[0,P[2]],[1,P[0]]]),0,0.5,1,0.5);glow(0.5,0.5,0.3+Z*0.2,P[4],0.5);
n=6+D*4;for(k=0;k<n;k++){var wy=0.5+Math.pow(k/n,1.6-Z*0.6)*0.5,amp=0.004+0.02*k/n,ph=R()*6.28,pts=[[0,1]];for(i=0;i<=40;i++){var t=i/40;pts.push([t,wy+amp*Math.sin(t*(20-k)+ph)]);}pts.push([1,1]);poly(pts,rgba(k%2?P[1]:P[2],0.25+0.1*(k%3)));}
for(i=0;i<D*25;i++){var sx=0.5+(R()-0.5)*0.3,sy=0.5+R()*0.45;rect(rgba(P[4],0.5*R()),sx,sy,0.02+R()*0.04,0.002);}break;
case'sunset':
rect(lin(0,0.62,[[0,P[0]],[0.5,P[1]],[1,P[3]]]),0,0,1,0.62);
var sy2=0.45+Z*0.12;glow(0.5,sy2,0.45,P[4],0.6);circle(0.5,sy2,0.07,P[4]);
peaks(0.62,0.25,rgba(P[2],0.6));peaks(0.62,0.15,rgba(P[0],0.85));
rect(lin(0.62,1,[[0,P[3]],[1,P[0]]]),0,0.62,1,0.38);
for(i=0;i<8+D*6;i++){var ry=0.63+R()*0.35,rw=0.03+(0.2*(1-(ry-0.62)/0.38))*R();rect(rgba(P[4],0.35*R()+0.1),0.5-rw/2,ry,rw,0.003);}break;
case'stage':
rect(lin(0,1,[[0,P[0]],[1,P[1]]]),0,0,1,1);
n=2+D*2;c.globalCompositeOperation='lighter';for(i=0;i<n;i++){var bx=(i+0.5)/n,tx=0.5+(R()-0.5)*(0.6+Z*0.6),bw=0.05+R()*0.05;poly([[bx-0.008,0],[bx+0.008,0],[tx+bw,0.85],[tx-bw,0.85]],rgba(P[2+i%3],0.18));glow(bx,0.01,0.04,P[4],0.8);}
c.globalCompositeOperation='source-over';
rect(lin(0.8,1,[[0,P[2]],[1,P[0]]]),0,0.8,1,0.2);glow(0.5,0.82,0.35,P[3],0.4);
for(i=0;i<20+D*15;i++)circle(R(),0.9+R()*0.12,0.012+R()*0.01,rgba(P[0],0.95));
for(i=0;i<D*40;i++)circle(R(),R()*0.8,0.001,rgba(P[4],0.5));break;
default:
rect(lin(0,1,[[0,P[0]],[1,P[1]]]),0,0,1,1);
n=6+D*6;for(i=0;i<n;i++){var cx=R(),cy=R(),r=0.05+R()*0.25*(0.5+Z),m=3+(R()*4|0),q=[],rt=R()*6.28;for(k=0;k<m;k++){var an=rt+k*6.2832/m;q.push([cx+r*Math.cos(an)*H/W,cy+r*Math.sin(an)]);}poly(q,rgba(P[1+i%4],0.15+0.3*R()));}
for(i=0;i<D*4;i++){c.strokeStyle=rgba(P[4],0.4);c.lineWidth=1+R()*3;c.beginPath();c.moveTo(0,Y(R()));c.lineTo(W,Y(R()));c.stroke();}
glow(R(),R(),0.4,P[4],0.25);}
rect(lin(0,1,[[0,'rgba(0,0,0,'+(0.15+Z*0.25)+')'],[0.3,'rgba(0,0,0,0)'],[0.7,'rgba(0,0,0,0)'],[1,'rgba(0,0,0,'+(0.2+Z*0.3)+')']]),0,0,1,1);
}finally{c.restore();}
}
return{styles:styles,validateBackdrop:validateBackdrop,drawBackdrop:drawBackdrop};
});
