(function(){'use strict';
const $=id=>document.getElementById(id),g=$('preview').getContext('2d'),D=window.Direction3;
const examples={lantern:'assets 5 lanterns, 2 pines, 1 arch; layout grove; palette winter; seed 32; detail 3; motion bob; seconds 3; camera orbit; arc 75; asset 1 color #ffc08a; asset 1 glow .6; asset 8 motion still',crystal:'assets 4 crystals, 2 twisted spires, 1 shell; layout ring; palette neon; seed 91; motion spin; seconds 3; background #18233d; camera orbit; distance 8.5; asset 7 size .7 .55 .7; asset 7 rotation 0 25 0',flower:'assets 3 flowers, 2 rocks, 1 arch; layout cluster; palette forest; motion rock; detail 3; camera dolly; seconds 2; asset 6 motion still; asset 6 at 0 0 -1.5'};
let result=null,frame=0,playing=false,raf=0,origin=0,start=0,stale=true;
const say=(id,t,bad=false)=>{$(id).textContent=t;$(id).classList.toggle('bad',bad);};
function gate(){let ok=result&&!stale&&$('review').checked;for(let id of ['saveIntent','saveDesign','savePlan'])$(id).disabled=!ok;}
function stop(){playing=false;cancelAnimationFrame(raf);$('play').textContent='Play';}
function changed(){stale=true;check(false);$('review').disabled=true;gate();if(result)say('export','Directions changed. Compile again to export; last valid preview retained.');}
function check(v){$('review').checked=v;}
function draw(){if(!result)return;frame=Math.max(0,Math.min(result.plan.frames-1,frame));AssetPreview.draw(g,result.plan,frame,-1);$('scrub').value=frame;$('frame').textContent=(frame+1)+' / '+result.plan.frames;}
function apply(r){stop();result=r;stale=false;frame=0;check(false);$('review').disabled=false;gate();$('play').disabled=$('reset').disabled=$('scrub').disabled=false;$('scrub').max=r.plan.frames-1;let label=r.intent.groups.map(z=>z.count+' '+z.type).join(' · ');$('title').textContent=label;say('report',r.report.assets+' assets · '+r.report.triangles+' design triangles · '+r.report.frames+' frames @ '+r.report.fps+' fps\n'+r.report.notes);say('status','Compiled validated actual 3D geometry. Review before exporting.');say('export','Exports are unapproved TEST.');draw();}
function attempt(f){try{apply(f());}catch(e){changed();say('status','Not compiled — '+e.message,true);}}
$('direction').value=examples.lantern;$('direction').oninput=changed;$('intent').oninput=changed;
$('examples').onchange=()=>{let e=examples[$('examples').value];if(e){$('direction').value=e;changed();}};
$('compile').onclick=()=>attempt(()=>D.fromText($('direction').value));
$('applyIntent').onclick=()=>attempt(()=>{let s=$('intent').value;if(s.length>16000)throw Error('Intent exceeds 16000 characters');return D.fromJSON(s);});
$('showIntent').onclick=()=>{if(result){$('intent').value=JSON.stringify(result.intent,null,2);say('status','Current intent copied into the editor, not system clipboard.');}};
$('review').onchange=gate;$('reset').onclick=()=>{stop();frame=0;draw();};$('scrub').oninput=()=>{stop();frame=Number($('scrub').value);draw();};
$('play').onclick=()=>{if(playing){stop();return;}playing=true;$('play').textContent='Pause';origin=frame;start=performance.now();function tick(t){if(!playing)return;frame=(origin+Math.floor(Math.max(0,t-start)*result.plan.fps/1000))%result.plan.frames;draw();raf=requestAnimationFrame(tick);}raf=requestAnimationFrame(tick);};
function download(label,data){if(!result||stale||!$('review').checked)return;let url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Moon 3D Director '+label+' '+new Date().toISOString().replace(/[:.]/g,'-')+' TEST.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);say('export','Downloaded '+label+' TEST JSON. No render or release implied.');}
$('saveIntent').onclick=()=>download('Intent',result.intent);$('saveDesign').onclick=()=>download('Editable Design',result.design);$('savePlan').onclick=()=>download('Renderer Plan',result.plan);
})();