/* Vibe approximate Canvas preview and timeline, adapted to existing exact plan fields. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.OverlayView=factory()})(typeof self!=='undefined'?self:this,function(){
'use strict';
function pickFrame(arr,frame){if(!arr||!arr.length)return null;let best=null;for(const s of arr){if(!best||Math.abs(s.frame-frame)<Math.abs(best.frame-frame)||(Math.abs(s.frame-frame)===Math.abs(best.frame-frame)&&s.frame<best.frame))best=s;}return best;}
function drawPreview(ctx,plan,frame,images,adapter,selected=-1){
 const cw=ctx.canvas.width,ch=ctx.canvas.height,bw=plan.base.width,bh=plan.base.height;
 ctx.save();ctx.clearRect(0,0,cw,ch);ctx.fillStyle='#101b2d';ctx.fillRect(0,0,cw,ch);
 const scale=Math.min(cw/bw,ch/bh),dw=bw*scale,dh=bh*scale,ox=(cw-dw)/2,oy=(ch-dh)/2;
 ctx.beginPath();ctx.rect(ox,oy,dw,dh);ctx.clip();
 const out={baseFrame:frame,baseSampledFrame:null,layers:[],bounds:{left:ox,top:oy,width:dw,height:dh}};
 const baseSnap=pickFrame(images.get(plan.base.sha256),frame);
 if(baseSnap){ctx.drawImage(baseSnap.image,ox,oy,dw,dh);out.baseSampledFrame=baseSnap.frame;}else out.baseMissing=true;
 plan.layers.forEach((layer,i)=>{const st=adapter.layerState(layer,frame,bw,bh),rec={index:i,sourceFrame:null,sampledFrame:null,opacity:0,active:false,missing:false};
 if(st){rec.active=true;rec.opacity=st.opacity;rec.sourceFrame=st.source_frame;const snap=pickFrame(images.get(layer.source.sha256),st.source_frame);if(snap){rec.sampledFrame=snap.frame;ctx.save();ctx.globalAlpha=st.opacity;ctx.drawImage(snap.image,ox+st.left*scale,oy+st.top*scale,st.width*scale,st.height*scale);ctx.restore();}else rec.missing=true;}
 if(i===selected&&st){ctx.save();ctx.strokeStyle='#ffd54a';ctx.lineWidth=Math.max(1,2*scale);ctx.strokeRect(ox+st.left*scale,oy+st.top*scale,st.width*scale,st.height*scale);ctx.restore();}out.layers.push(rec);});
 ctx.restore();return out;}
function drawTimeline(ctx,plan,frame,selected=-1){const cw=ctx.canvas.width,ch=ctx.canvas.height,total=plan.base.frames,layers=plan.layers;
ctx.save();ctx.clearRect(0,0,cw,ch);ctx.fillStyle='#10213a';ctx.fillRect(0,0,cw,ch);
const left=29,top=8,gap=5,rowH=18,width=cw-left-10,px=f=>left+(f/total)*width,step=Math.max(1,Math.round(total/24));
for(let f=0;f<=total;f+=step){ctx.strokeStyle='rgba(255,255,255,.12)';ctx.beginPath();ctx.moveTo(px(f),top);ctx.lineTo(px(f),top+(layers.length+1)*(rowH+gap));ctx.stroke();}
layers.forEach((l,i)=>{let y=top+i*(rowH+gap),x0=px(l.start),x1=px(l.end);
if(i===selected){ctx.fillStyle='rgba(255,213,74,.20)';ctx.fillRect(left,y,width,rowH);}ctx.font='12px system-ui';ctx.fillStyle='#c5dbea';ctx.fillText(String(i+1),5,y+13);
ctx.fillStyle='rgba(120,180,255,.65)';ctx.fillRect(x0,y,Math.max(1,x1-x0),rowH);
const ramp=(from,to,reverse)=>{if(to<=from)return;let g=ctx.createLinearGradient(from,0,to,0);g.addColorStop(0,reverse?'rgba(20,35,58,0)':'rgba(20,35,58,.8)');g.addColorStop(1,reverse?'rgba(20,35,58,.8)':'rgba(20,35,58,0)');ctx.fillStyle=g;ctx.fillRect(from,y,to-from,rowH)};
ramp(x0,px(l.start+l.fadeIn),false);ramp(px(l.end-l.fadeOut),x1,true);});
const ph=px(frame);ctx.strokeStyle='#ff8b82';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(ph,top-2);ctx.lineTo(ph,top+layers.length*(rowH+gap));ctx.stroke();ctx.restore();
return{left,width,rowHeight:rowH,top,gap,activeFrames:layers.filter(l=>frame>=l.start&&frame<l.end).length};}
return{drawPreview,drawTimeline};});