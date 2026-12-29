(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.LayerPartition=factory()})(typeof self!=='undefined'?self:this,function(){'use strict';
const need=(q,m)=>{if(!q)throw Error(m)},int=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const MAX_PIXELS=1_000_000,MAX_REGIONS=16,MAX_PAD_RADIUS=16,MAX_PAD_PIXELS=512,MAX_UNDER_PIXELS=4096;
function bounded(w,h,source,roles,mode){need(int(w,1,2000)&&int(h,1,2000)&&w*h<=MAX_PIXELS,'Layer partition dimensions exceed budget');need(source instanceof Uint8ClampedArray&&source.length===w*h*4,'Invalid foreground RGBA');need(Array.isArray(roles)&&int(roles.length,1,MAX_REGIONS)&&['nearest','frontmost'].includes(mode),'Invalid ownership method or role count');let names=[];for(const r of roles){need(r&&typeof r.name==='string'&&/^[A-Za-z][A-Za-z0-9]{0,25}$/.test(r.name)&&!names.includes(r.name)&&r.coverage instanceof Uint8ClampedArray&&r.coverage.length===w*h&&Array.isArray(r.pivot)&&r.pivot.length===2&&r.pivot.every(Number.isFinite)&&r.pivot[0]>=0&&r.pivot[0]<w&&r.pivot[1]>=0&&r.pivot[1]<h&&int(r.padRadius,0,MAX_PAD_RADIUS),'Invalid region/coverage/pivot/pad radius');names.push(r.name);}for(const r of roles)need(r.parent===null||(typeof r.parent==='string'&&names.includes(r.parent)&&r.parent!==r.name),'Invalid adjacent parent');for(const r of roles){let cur=r,seen=new Set;while(cur.parent!==null){need(!seen.has(cur.name),'Parent cycle');seen.add(cur.name);cur=roles[names.indexOf(cur.parent)];}}return names;}
function partition(source,w,h,roles,mode='nearest',underlap=0){need(int(underlap,0,1),'Underlap must be 0 or 1 pixel');
 const names=bounded(w,h,source,roles,mode),n=w*h,k=roles.length,owner=new Int16Array(n).fill(-1),layers=roles.map(()=>new Uint8ClampedArray(n*4)),primary=roles.map(()=>0),pad=roles.map(()=>0),byName=o=>Object.fromEntries(names.map((name,i)=>[name,o[i]]));
 const report={foreground:0,covered:0,uncovered:0,contourOverlap:0,primaryOverlap:0,padPixels:0,distinctPadded:0,restMismatches:0,alphaOutsideSource:0,primaryByRole:null,padByRole:null};
 function copyPixel(r,p){let j=p*4;layers[r][j]=source[j];layers[r][j+1]=source[j+1];layers[r][j+2]=source[j+2];layers[r][j+3]=source[j+3];}
 for(let p=0;p<n;p++){if(!source[4*p+3])continue;report.foreground++;let best=0,count=0;for(let i=0;i<k;i++){const a=roles[i].coverage[p];if(a>0){count++;if(a>best)best=a;}}if(count>1)report.contourOverlap++;if(!count){report.uncovered++;continue;}const cut=best>=128?Math.max(128,best-24):best;let chosen=-1,dmin=Infinity,x=p%w,y=Math.floor(p/w);
  for(let i=0;i<k;i++){const a=roles[i].coverage[p];if(a<cut||!a)continue;if(mode==='frontmost'){chosen=i;continue;}const [px,py]=roles[i].pivot,d=(x-px)**2+(y-py)**2;if(d<=dmin){chosen=i;dmin=d;}}
  need(chosen>=0,'Ownership invariant');owner[p]=chosen;primary[chosen]++;report.covered++;copyPixel(chosen,p);
 }
 // Optional, bounded joint extension. Only exact opaque source pixels owned by the direct parent
 // inside the child pivot circle, connected to a child primary pixel by four-neighbor growth.
 // No hidden texture synthesis, no paint outside source, no extra partial-alpha compositing.
 const padded=new Uint8Array(n);
 for(let i=0;i<k;i++){const r=roles[i],radius=r.padRadius,parent=names.indexOf(r.parent);if(!radius||parent<0||!primary[i])continue;const [cx,cy]=r.pivot,mask=new Uint8Array(n),queue=new Int32Array(Math.min(MAX_PAD_PIXELS,Math.ceil(Math.PI*radius*radius))),cap=queue.length;let head=0,tail=0;
  function eligible(p){if(p<0||p>=n||mask[p]||owner[p]!==parent||source[p*4+3]!==255)return false;const x=p%w,y=(p/w)|0;return (x-cx)**2+(y-cy)**2<=radius*radius;}
  function add(p){if(tail>=cap||!eligible(p))return;mask[p]=1;queue[tail++]=p;}
  const x0=Math.max(0,Math.floor(cx-radius-1)),x1=Math.min(w-1,Math.ceil(cx+radius+1)),y0=Math.max(0,Math.floor(cy-radius-1)),y1=Math.min(h-1,Math.ceil(cy+radius+1));
  function around(p){let x=p%w,y=(p/w)|0;if(x>0)add(p-1);if(x<w-1)add(p+1);if(y>0)add(p-w);if(y<h-1)add(p+w);}
  for(let y=y0;y<=y1&&tail<cap;y++)for(let x=x0;x<=x1&&tail<cap;x++)if(owner[y*w+x]===i)around(y*w+x);
  while(head<tail){let p=queue[head++];copyPixel(i,p);pad[i]++;report.padPixels++;if(!padded[p]){padded[p]=1;report.distinctPadded++;}around(p);}
 }
 // Optional underlap: a piece also keeps the exact opaque pixels a piece drawn after it hides, one pixel past their shared edge.
 // Two soft moving edges then no longer let the plate through. The upper piece covers every copy at rest.
 if(underlap){const under=roles.map(()=>0),seen=new Uint8Array(n);report.underPixels=0;report.distinctUnder=0;
  for(let p=0;p<n;p++){const o=owner[p];if(o<1||source[p*4+3]!==255)continue;const x=p%w;for(const q of [x>0?p-1:-1,x<w-1?p+1:-1,p-w,p+w]){const i=q>=0&&q<n?owner[q]:-1;if(i<0||i>=o||layers[i][p*4+3])continue;need(under[i]<MAX_UNDER_PIXELS,'Region '+names[i]+' would need more than '+MAX_UNDER_PIXELS+' underlap pixels; its edge is too ragged. Turn the underlap off.');copyPixel(i,p);under[i]++;report.underPixels++;if(!seen[p]){seen[p]=1;report.distinctUnder++;}}}
  report.underByRole=byName(under);
 }
 // An opaque duplicated pixel has identical RGB/alpha in every participating layer. Partial-alpha
 // pixels belong to exactly one layer. Consequently the ordered rest stack exactly restores each
 // covered source RGBA sample; measure unlike pixels rather than assuming.
 for(let p=0;p<n;p++){let j=4*p,stack=0,top=-1,bad=false;for(let r=0;r<k;r++){let a=layers[r][j+3];if(!a)continue;stack++;top=r;if(!source[j+3]||a>source[j+3])report.alphaOutsideSource++;if(a!==source[j+3]||layers[r][j]!==source[j]||layers[r][j+1]!==source[j+1]||layers[r][j+2]!==source[j+2])bad=true;}
  if(owner[p]<0){if(top>=0)report.restMismatches++;}else if(bad||top<0||(source[j+3]<255&&stack>1))report.restMismatches++;
 }
 report.primaryByRole=byName(primary);report.padByRole=byName(pad);return {owner,layers:byName(layers),report};}
// Pixels a piece owns that also lie inside another piece's contour, away from its own joint. They travel with this piece and can tear the other one.
function taken(part,w,h,roles,radius=16){const out={};for(const r of roles){const c=takenPixels(part,w,h,roles,r.name,radius).pixels.length;if(c)out[r.name]=c;}return out;}
// The same pixels one by one, with how many lie in each other outline. A pixel inside two other outlines counts for both.
function takenPixels(part,w,h,roles,name,radius=16){const i=roles.findIndex(r=>r.name===name);need(i>=0,'Unknown region');const r=roles[i],pixels=[],from={};if(r.parent===null)return {pixels,from};for(let p=0;p<w*h;p++){if(part.owner[p]!==i||(p%w-r.pivot[0])**2+(((p/w)|0)-r.pivot[1])**2<=radius*radius)continue;let hit=false;roles.forEach((q,k)=>{if(k!==i&&q.coverage[p]>=128){hit=true;from[q.name]=(from[q.name]||0)+1;}});if(hit)pixels.push(p);}return {pixels,from};}
// How far, in pixels, the farthest of them is carried from the piece it also belongs to. Distance only; not proof of a visible tear.
function carried(t,w,roles,name,matrices){let worst=0;const m=matrices[name];for(const q of roles){if(!t.from[q.name])continue;const o=matrices[q.name];for(const p of t.pixels){if(q.coverage[p]<128)continue;const x=p%w,y=(p/w)|0;worst=Math.max(worst,Math.hypot((m[0]-o[0])*x+(m[2]-o[2])*y+m[4]-o[4],(m[1]-o[1])*x+(m[3]-o[3])*y+m[5]-o[5]));}}return worst;}
function inspectJoint(part,w,h,roles,name,matrices,radius=16){need(int(radius,4,24)&&part&&part.owner instanceof Int16Array&&part.owner.length===w*h&&part.layers,'Invalid joint probe');const i=roles.findIndex(x=>x.name===name);need(i>=0,'Unknown probe role');const r=roles[i],pi=roles.findIndex(x=>x.name===r.parent),out={eligible:0,uncovered:0,overlap:0,outside:0,covered:0};if(pi<0)return out;const parent=roles[pi];function mat(n){const a=matrices[n];need(Array.isArray(a)&&a.length===6&&a.every(Number.isFinite),'Invalid pose matrix');return a;}function inv(m){const [a,b,c,d,e,f]=m,det=a*d-b*c;need(Math.abs(det)>1e-9,'Degenerate pose matrix');return[d/det,-b/det,-c/det,a/det,(c*f-d*e)/det,(b*e-a*f)/det];}function apply(m,x,y){return[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];}const pm=mat(parent.name),ip=inv(pm),ic=inv(mat(r.name)),pl=part.layers[parent.name],cl=part.layers[r.name],cx=r.pivot[0],cy=r.pivot[1];function alpha(a,m,x,y){const q=apply(m,x,y),px=Math.round(q[0]),py=Math.round(q[1]);if(px<0||px>=w||py<0||py>=h)return 0;return a[(py*w+px)*4+3];}for(let y=Math.max(0,Math.floor(cy-radius));y<=Math.min(h-1,Math.ceil(cy+radius));y++)for(let x=Math.max(0,Math.floor(cx-radius));x<=Math.min(w-1,Math.ceil(cx+radius));x++){if((x-cx)**2+(y-cy)**2>radius*radius)continue;const o=part.owner[y*w+x];if((o!==i&&o!==pi)||part.layers[roles[o].name][(y*w+x)*4+3]<128)continue;const q=apply(pm,x,y);out.eligible++;if(q[0]<0||q[1]<0||q[0]>=w||q[1]>=h){out.outside++;continue;}const a=alpha(pl,ip,...q)>=128,b=alpha(cl,ic,...q)>=128;if(!a&&!b)out.uncovered++;else{out.covered++;if(a&&b)out.overlap++;}}return out;}
return {partition,taken,takenPixels,carried,inspectJoint,MAX_PIXELS,MAX_REGIONS,MAX_PAD_RADIUS,MAX_PAD_PIXELS,MAX_UNDER_PIXELS};
});

