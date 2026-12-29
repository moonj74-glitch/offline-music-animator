"""CPU mouth rig for short, single-angle shots. Called by sing.js only."""
import json
import os
from pathlib import Path
import subprocess as sp
import sys
import wave

sys.path.append(str(Path(sys.executable).parents[2] / 'env/Lib/site-packages'))
import cv2 as cv
import numpy as np
sys.path.append(str(Path(__file__).resolve().parent))
from sing_qc import Comparison, audit

cv.setNumThreads(2)
cv.ocl.setUseOpenCL(False)


def demand(valid, message):
    if not valid:
        raise ValueError(message)


def ease(x):
    x = np.clip(x, 0., 1.)
    return x*x*(3.-2.*x)


def poses(p):
    if 'keys' in p:
        keys = np.array(p['keys'], dtype=float)
        for f in range(p['frames']):
            i = max(1, np.searchsorted(keys[:, 0], f))
            a, b = keys[i-1:i+1]
            yield a[1:] + (b[1:]-a[1:])*ease((f-a[0])/(b[0]-a[0]))
        return
    # Low-pass the two controls, never dissolve between pictures. Preserve
    # lip closures even for a cue shorter than the sampling interval.
    targets = dict(A=(0,0), B=(.16,.1), C=(.57,.12), D=(.97,.1),
                   E=(.64,.78), F=(.35,1), G=(.10,0), H=(.35,.12), X=(0,0))
    values = np.zeros((p['frames'], 2))
    closed = np.zeros(p['frames'], dtype=bool)
    for cue in p['cues']:
        a, b = [round(cue[k]*p['fps']) for k in ('start','end')]
        values[a:b] = targets[cue['value']]
        if cue['value'] == 'A':
            closed[max(0,a-1):max(a+1,b)] = True
    smooth = np.pad(values, ((1,1),(0,0)), mode='edge')
    result = (smooth[:-2] + 2*smooth[1:-1] + smooth[2:])*.25
    result[closed] = 0
    yield from result


class Smile:
    def __init__(self, source, p):
        self.source = source
        self.drop = p['drop']
        xs, ys = np.array(p['line']).T
        h,w = source.shape[:2]
        self.span = xs[-1]-xs[0]
        margin = max(6, int(self.span*.06))
        x0,x1 = xs[0]-margin, xs[-1]+margin
        y0,y1 = ys.min()-margin, ys.max()+int(self.drop*3)+2*margin
        demand(self.span >= 20 and self.drop <= self.span*.32 and x0>=0 and
               y0>=0 and x1<w and y1<h, 'Smile needs more space or a shorter jaw drop')
        self.rect = x0,y0,x1,y1
        self.y,self.x = np.mgrid[y0:y1,x0:x1].astype('float32')
        self.u = (self.x-xs[0])/self.span
        self.d = self.y-np.interp(self.x,xs,ys).astype('float32')
        self.alpha = (ease(np.minimum(self.x-x0,x1-self.x)/margin) *
                      ease(np.minimum(self.y-y0,y1-self.y)/margin))
        self.grain = np.random.default_rng(1).normal(0,2,self.x.shape).astype('float32')

        # Fine light fibers in front of the mouth stay on the upper muzzle.
        # Separate their local contrast before moving the lower jaw.
        self.fibers = np.zeros_like(self.x)
        if p.get('strands'):
            for ax,ay,bx,by in p['strands']:
                demand(x0+8<=min(ax,bx) and max(ax,bx)<=x1-8 and y0<=ay<by<=y1,
                       'Foreground strand outside patch')
                ratio = (self.y-ay)/(by-ay)
                center = ax+(bx-ax)*ratio
                weight = ease(np.minimum(ratio,1-ratio)*7)*ease((4.-abs(self.x-center))/2.)
                self.fibers = np.maximum(self.fibers,weight)
            crop = source[y0:y1,x0:x1].astype('float32')
            base = (np.roll(crop,6,axis=1)+np.roll(crop,-6,axis=1))*.5
            contrast = np.maximum(0,(crop-base).mean(axis=2)-3)
            self.fibers *= contrast
            self.source = source.copy()
            self.source[y0:y1,x0:x1] = np.clip(crop-self.fibers[...,None],0,255).astype('uint8')
        self.original = source[y0:y1,x0:x1]

    def pose(self, opening, rounded):
        demand(opening<=0,'NOT ANIMATION: traced-still deformation refused')
        x0,y0,x1,y1 = self.rect
        if opening <= 0:
            return self.original
        # Pin both corners. The lower jaw follows the traced seam, carrying
        # fur down with it. Rounded vowels narrow the aperture towards center.
        v = (self.u-.46+.045*rounded)/(.49-.225*rounded)
        arch = np.maximum(0.,1.-v*v)**1.32
        gap = opening*self.drop*arch
        d = self.d
        below = np.maximum(0,d-gap)
        displacement = gap*(1-ease(below/(self.drop*2+.01)))
        # Below the opening, sample the original chin. Above it, keep the
        # original muzzle and nose stationary.
        sy = self.y-np.where(d>0, np.minimum(d,displacement), 0)
        jaw = cv.remap(self.source,self.x,sy.astype('float32'),cv.INTER_LINEAR)
        edge = max(.7,self.span/340)
        z = d/np.maximum(gap, .1)
        coverage = ease((np.minimum(d,gap-d)+edge)/(2*edge))*ease(gap/(2*edge))
        # Shadow under the upper lip, muted felt tongue, dark sewn edges.
        tongue = ease((z-.53-.58*(v+.06)**2)/.19)*ease((1.02-z)/.24)*ease(gap/(self.drop*.65))
        light = np.maximum(0,1-v*v)*ease(z/.7)
        inner = (np.array([12,13,31],np.float32) + self.grain[...,None]
                 + light[...,None]*[6,7,16] + tongue[...,None]*[20,21,52])
        return np.clip(jaw + coverage[...,None]*(inner-jaw) + self.fibers[...,None],0,255).astype('uint8')


class Track:
    """Register to the original on every frame, never accumulate drift."""
    def __init__(self, rig, region=None):
        self.gray = cv.cvtColor(rig.source,cv.COLOR_BGR2GRAY)
        mask = np.zeros_like(self.gray)
        x0,y0,x1,y1 = rig.rect
        r = int(rig.span*.8)
        mask[max(0,y0-r):y1+r,max(0,x0-r):x1+r] = 255
        if region:
            x,y,w,h=region
            demand(w>0 and h>0 and x+w<=mask.shape[1] and y+h<=mask.shape[0],'Tracking box outside image')
            mask[:]=0
            mask[y:y+h,x:x+w]=255
        mask[y0:y1,x0:x1] = 0
        self.points = cv.goodFeaturesToTrack(self.gray,350,.005,6,mask=mask)
        demand(self.points is not None and len(self.points)>=15,'Not enough fixed details around mouth')
        self.centers = np.float32([[[x0,y0],[x1,y1]]])
        self.last = None
        self.min_inliers = 350
        self.max_step = 0.
        self.history = []
        self.ratios = []
        self.residuals = []
        self.span = rig.span

    def fit(self,frame):
        gray = cv.cvtColor(frame,cv.COLOR_BGR2GRAY)
        q,ok,err = cv.calcOpticalFlowPyrLK(self.gray,gray,self.points,None,winSize=(25,25),maxLevel=3)
        back,rev,_ = cv.calcOpticalFlowPyrLK(gray,self.gray,q,None,winSize=(25,25),maxLevel=3)
        fb=np.linalg.norm(back-self.points,axis=2)
        valid = ((ok==1)&(err<22)&(rev==1)&(fb<.8)).ravel()
        demand(valid.sum()>=15,'Tracking lost. Check the shot start and reference.')
        mat,keep = cv.estimateAffinePartial2D(self.points[valid],q[valid],ransacReprojThreshold=1.8)
        demand(mat is not None and keep.sum()>=max(12,valid.sum()*.60,len(self.points)*.15)
               and .8<=mat[0,0]<=1.25 and abs(mat[0,1])<.12,'Unreliable registration')
        anchors=self.points[valid][keep.ravel().astype(bool)].reshape(-1,2)
        demand(np.ptp(anchors[:,0])>=self.span*.42 and np.ptp(anchors[:,1])>=self.span*.14,
               'Anchors are too tightly clustered. Select a larger patch of the face.')
        self.ratios.append(float(keep.sum()/valid.sum()))
        self.min_inliers = min(self.min_inliers,int(keep.sum()))
        centers = cv.transform(self.centers,mat)
        if self.last is not None:
            self.max_step = max(self.max_step,float(abs(centers-self.last).max()))
            demand(self.max_step<12,'Camera discontinuity. Use one continuous shot.')
        self.last = centers
        self.history.append(centers.reshape(-1))
        return mat

    def metrics(self):
        delta=np.diff(np.asarray(self.history),n=2,axis=0)
        return dict(minInliers=self.min_inliers,minInlierRatio=round(min(self.ratios),4),
                    maxStepPx=round(self.max_step,4),
                    accelerationRms=round(float(np.sqrt(np.mean(delta**2))),4) if delta.size else None,
                    worstEdgeMedian=round(max(self.residuals),2))


def composite(frame,rig,pose,mat,track):
    x0,y0,x1,y1 = rig.rect
    if mat is None:
        frame[y0:y1,x0:x1] = pose
        return frame
    points = cv.transform(np.float32([[[x0,y0],[x0,y1],[x1,y0],[x1,y1]]]),mat)[0]
    x,y,w,h = cv.boundingRect(points)
    demand(x>=0 and y>=0 and x+w<=frame.shape[1] and y+h<=frame.shape[0],'Mouth left frame')
    local = mat.copy()
    local[:,2] += mat[:,:2]@[x0,y0]-[x,y]
    patch = cv.warpAffine(pose,local,(w,h),flags=cv.INTER_CUBIC,borderMode=cv.BORDER_REPLICATE)
    alpha = cv.warpAffine(rig.alpha,local,(w,h))[...,None]
    base = frame[y:y+h,x:x+w]
    # Robust local exposure correction from the surrounding feather. Bound
    # the correction so a bad match cannot repaint the whole patch.
    ring=(alpha[:,:,0]>.15)&(alpha[:,:,0]<.85)
    demand(ring.sum()>30,'Too few pixels on the feather edge')
    diff=base[ring].astype('float32')-patch[ring]
    offset=np.clip(np.median(diff,axis=0),-12.,12.)
    edge=float(np.median(abs(diff-offset)))
    track.residuals.append(edge)
    demand(edge<=24,'Mouth edge does not match the plate. Check tracking and light.')
    adjusted=np.clip(patch.astype('float32')+offset,0,255)
    base[:] = np.rint(base*(1-alpha)+adjusted*alpha).astype('uint8')
    return frame


def run(p):
    demand(not p.get('output'),'NOT ANIMATION: traced-still rendering refused')
    ff = [os.path.join(p['bin'],'ffmpeg.exe'),'-v','error','-xerror','-nostdin','-n','-threads','2']
    local = ['-protocol_whitelist','file,pipe']
    flags = dict(creationflags=sp.CREATE_NO_WINDOW)
    fps,n = p['fps'],p['frames']
    with wave.open(p['audio'],'rb') as wav:
        samples, rate = wav.getnframes(),wav.getframerate()
        demand(wav.getsampwidth()==2 and wav.getnchannels() in (1,2) and
               abs(samples-rate*n/fps)<=1 and 8000<=rate<=96000,
               'Use mono/stereo 16-bit PCM WAV matching frame count within one sample')
        raw_pcm=wav.readframes(samples)
        demand(len(raw_pcm)==samples*2*wav.getnchannels(),'Truncated WAV')
        pcm=np.frombuffer(raw_pcm,'<i2').reshape(-1,wav.getnchannels())
    with open(p['image'],'rb') as src:
        head=src.read(24)
    demand(head[:8]==b'\x89PNG\r\n\x1a\n' and int.from_bytes(head[16:20],'big')<=3840 and
           int.from_bytes(head[20:24],'big')<=2160,'Expected PNG up to 3840x2160')
    source = cv.imdecode(np.fromfile(p['image'],dtype='uint8'),cv.IMREAD_COLOR)
    demand(source is not None,'Cannot decode PNG')
    h,w = source.shape[:2]
    demand(w%2==h%2==0,'Even frame dimensions required')
    rig = Smile(source,p)
    track = Track(rig,p.get('trackRegion')) if p.get('video') else None
    probe = [os.path.join(p['bin'],'ffprobe.exe'),'-v','error',*local,'-of','json','-show_streams']
    if track:
        info = json.loads(sp.check_output(probe+[p['video']],timeout=15,**flags))
        video = next(s for s in info['streams'] if s['codec_type']=='video')
        demand((video['width'],video['height'])==(w,h) and
               float(video['duration'])>=p['at']+n/fps-.001 and abs(float(video['start_time']))<.001,
               'Moving plate must match dimensions and cover shot from zero-based timeline')
    motion=list(poses(p))
    compare=p.get('compare',False)
    width,height=(1920,1080) if compare else (w,h)
    report = dict(mode='dry-run',comparison=compare,frames=n,width=width,height=height,fps=fps,seconds=n/fps,
                  audioSamples=samples,tracking=bool(track))
    if not p['output']:
        return report
    board=Comparison(p,rig,pcm,motion) if compare else None
    from contextlib import ExitStack
    with ExitStack() as stack:
        if track:
            dec = stack.enter_context(sp.Popen(ff+local+['-ss',str(p['at']),'-i',p['video'],
                '-map','0:v:0','-vf',f'fps={fps}','-frames:v',str(n),'-pix_fmt','bgr24','-f','rawvideo','pipe:1'],
                stdout=sp.PIPE,**flags))
        codec = ['-c:a','alac'] if p.get('lossless') else ['-c:a','aac','-b:a','320k']
        enc = stack.enter_context(sp.Popen(ff+['-f','rawvideo','-s',f'{width}x{height}','-pix_fmt','bgr24',
            '-framerate',str(fps),'-i','pipe:0',*local,'-i',p['audio'],'-map','0:v:0','-map','1:a:0',
            '-c:v','libx264','-threads','3','-preset','veryfast','-crf','15','-pix_fmt','yuv420p',
            *codec,'-movflags','+faststart',p['output']],stdin=sp.PIPE,**flags))
        for i,pose in enumerate(motion):
            if track:
                raw = dec.stdout.read(w*h*3)
                demand(len(raw)==w*h*3,'Short moving plate')
                frame = np.frombuffer(raw,np.uint8).reshape(h,w,3).copy()
                try:
                    mat = track.fit(frame)
                except ValueError as exc:
                    raise ValueError(f'Frame {i}: {exc}') from exc
            else:
                frame,mat = source.copy(),None
            before=frame.copy() if board else None
            changed=composite(frame,rig,rig.pose(*pose),mat,track)
            enc.stdin.write((board.frame(i,before,changed) if board else changed).data)
        enc.stdin.close()
        demand(enc.wait(timeout=30)==0,'Video encoding failed')
        if track:
            demand(dec.wait(timeout=10)==0,'Moving plate decode failed')
            report.update(track.metrics())
    report.update(audit(probe,ff,local,flags,p,pcm,rate))
    report['mode']='complete'
    return report


if __name__=='__main__':
    try:
        print(json.dumps(run(json.load(sys.stdin))))
    except Exception as error:
        sys.exit(str(error))
