'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {phraseKeys}=require('../sing-phrases');
test('phrase tracks keep closures, vowel holds, glides and deterministic timing',()=>{
  const p=[[0,'M'],[1,'AH'],[9,'AH'],[32,'P'],[33,'B'],[35,'AY'],[48,'REST']];
  const a=phraseKeys(p,50,24);
  assert.deepEqual(a,phraseKeys(p,50,24));
  for(const i of [0,32,33,34,48,49])assert.equal(a[i][1],0);
  for(const [i,[f,o,r]] of a.entries()){
    assert.equal(i,f);
    assert.ok(o>=0&&o<=1&&r>=0&&r<=1);
  }
  assert.ok(a[5][1]>.88 && a[5][1]-a[25][1]<.08);
  assert.ok(a[39][1]>a[46][1]+.25);
});
test('malformed phrase plans fail before encoding',()=>{
  for(const p of [[],[[1,'B']],[[0,'B'],[0,'P']],[[0,'X']],[[0,'toString']],[[0,'S',0]],[[0,'OH'],[24,'EH']]])
    assert.throws(()=>phraseKeys(p,24,24));
});
test('synthetic tracker resists background movement, detects jumps and tests sample offset',()=>{
  const {spawnSync}=require('node:child_process');
  const env=require('../gpu-face').safeEnv();
  const check=spawnSync('C:\\Users\\jason\\api-programs\\gpu-animation-lab\\python\\cpython-3.10-windows-x86_64-none\\python.exe',
    ['-B','-c',String.raw`from sing_render import Track,Smile,cv,np
from sing_qc import alignment
rng=np.random.default_rng(7)
x=rng.integers(-3000,3000,(24000,2),dtype=np.int16)
assert alignment(x,x.copy(),24000,False)['audioLagSamples']==0
for bad in [np.roll(x,4800,axis=0),x[::-1]]:
    try: alignment(x,bad,24000,False)
    except ValueError: pass
    else: raise AssertionError('shifted audio passed')
a=cv.GaussianBlur(rng.integers(0,255,(360,640,3),dtype=np.uint8),(5,5),1)
rig=Smile(a,{'drop':20,'line':[[200,200],[290,208],[380,200]]})
tracker=Track(rig,[170,50,255,230])
errs=[]
for i in range(9):
    d=i*.42
    b=cv.warpAffine(a,np.float32([[1,0,d],[0,1,-d/2]]),(640,360))
    b[:,:110]=np.roll(a[:,:110],-i,axis=0)
    m=tracker.fit(b)
    errs.append(np.linalg.norm(m@[290,200,1]-[290+d,200-d/2]))
assert max(errs)<.20,errs
try: tracker.fit(np.roll(a,20,axis=1))
except ValueError: pass
else: raise AssertionError('jump accepted')
print(max(errs))`],{env,cwd:require('node:path').dirname(__dirname),encoding:'utf8',windowsHide:true,timeout:20000});
  assert.equal(check.status,0,check.stderr);
  console.log('Maximum synthetic registration error (px)',check.stdout.trim());
});
