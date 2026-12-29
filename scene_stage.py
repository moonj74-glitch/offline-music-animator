"""Frame-exact CPU scene renderer. Media stays on the approved local drive."""
from __future__ import annotations
from argparse import ArgumentParser
from collections import Counter
import json, hashlib
from math import cos, sin
from pathlib import Path
import subprocess as sp
import sys
import time
from movie_check import verify
import cv2 as cv
import numpy as np
from scene_motion import Field, MovingLayer, clamp, ease, mix

def job_digest(raw,plan,begin,end):
    digest=hashlib.sha256(hashlib.sha256(raw).digest())
    digest.update(f'{begin}:{end}'.encode())
    files=[plan['audio']]+[s[k] for s in plan['scenes'] for k in ('image','video','overlay') if k in s]
    files.extend(piece['image'] for s in plan['scenes'] for piece in s.get('cutouts',[]))
    for name in files:
        item=hashlib.sha256()
        with approved(name).open('rb') as stream:
            for block in iter(lambda:stream.read(1048576),b''):item.update(block)
        digest.update(item.digest())
    return digest.hexdigest()

HOME=Path(r'C:\Users\jason')
FF=HOME/'scoop/apps/ffmpeg-shared/current/bin/ffmpeg.exe'
FFP=FF.with_name('ffprobe.exe')
FLAGS=getattr(sp,'CREATE_NO_WINDOW',0)|getattr(sp,'BELOW_NORMAL_PRIORITY_CLASS',0)
if sys.platform!='win32':
    HOME,FF,FFP=Path.cwd().resolve(),'ffmpeg','ffprobe'
BASE=[str(FF),'-hide_banner','-loglevel','error','-xerror','-n','-nostdin']
LOCAL=['-protocol_whitelist','file,pipe']
ACTIONS={'turn','nod','paw','strum','leaf','fall','flip','wag','rock'}
EFFECTS={'snow','dust','petals','steam','fog','window','drops','fire','light','glints'}
cv.setNumThreads(2)
cv.ocl.setUseOpenCL(False)

def approved(value,want_file=True):
    p=Path(value)
    if not p.is_absolute() or '..' in p.parts:
        raise ValueError('Expected an absolute local media path')
    actual=p.resolve(strict=want_file)
    if not actual.is_relative_to(HOME) or any(a.lower().startswith('onedrive') for a in actual.parts):
        raise ValueError('Expected an approved path outside OneDrive')
    if want_file and not actual.is_file():
        raise ValueError(f'File required for {p.name}')
    return actual

def read_image(path,w,h,alpha=False):
    flags=cv.IMREAD_UNCHANGED if alpha else cv.IMREAD_COLOR
    img=cv.imdecode(np.fromfile(path,dtype=np.uint8),flags)
    if img is None or (alpha and (img.ndim!=3 or img.shape[2]!=4)):
        raise ValueError(f'Cannot load required image channels from {path}')
    if img.dtype==np.uint16:
        img=((img.astype(np.uint32)+128)//257).astype(np.uint8)
    if img.dtype!=np.uint8:raise ValueError('Unsupported image depth')
    if img.shape[1]*h!=img.shape[0]*w:raise ValueError('Provide a matching aspect ratio; no stretching')
    return cv.resize(img,(w,h),interpolation=cv.INTER_AREA if img.shape[1]>w else cv.INTER_CUBIC)

def finite(v,lo,hi):
    return type(v) in (int,float) and lo<=v<=hi

def unit_point(pt):
    return len(pt)==2 and all(finite(v,0,1) for v in pt)

def check_clip_lengths(plan):
    """Probe each distinct local clip once, including offsets and both sides of a dissolve."""
    ends=[b for _,b in plan['boundaries']]+[plan['frames']]
    starts=[0]+[a for a,_ in plan['boundaries']]
    lengths={}
    for scene,start,end in zip(plan['scenes'],starts,ends):
        if 'video' not in scene:
            continue
        path=approved(scene['video'])
        if path not in lengths:
            try:
                raw=sp.check_output([str(FFP),'-v','error',*LOCAL,'-select_streams','v:0',
                    '-show_entries','stream=duration','-of','json',str(path)],creationflags=FLAGS,timeout=30)
                info=json.loads(raw)['streams']
                if not info:
                    raise ValueError('missing video stream')
                duration=float(info[0]['duration'])
                if not 0<duration<float('inf'):
                    raise ValueError('invalid duration')
                lengths[path]=duration
            except (sp.SubprocessError,KeyError,TypeError,ValueError) as exc:
                raise ValueError(f"{scene['id']} cannot verify video duration for {path.name}") from exc
        needed=scene.get('at',0)+(end-start)/plan['fps']
        if needed>lengths[path]+0.00001:
            raise ValueError(f"{scene['id']} input clip ended early: need {needed:.6f}s including offset, have {lengths[path]:.6f}s")


def validate(plan):
    w,h,fps,n=map(plan.get,('width','height','fps','frames'))
    if fps in ('30000/1001',29.97):fps=30000/1001
    if (type(w) is not int or type(h) is not int or w%2 or h%2 or not (64<=w<=3840 and 64<=h<=2160)
        or (type(fps) is not int and fps!=30000/1001) or not 12<=fps<=60 or type(n) is not int or not 1<=n<=fps*60*20):
        raise ValueError('Invalid project dimensions, rate or length')
    scenes=plan['scenes']
    if not isinstance(scenes,list) or not scenes or len(scenes)>180:
        raise ValueError('Expected 1–180 scenes')
    curves=plan['boundaries']
    if len(curves)!=len(scenes)-1:
        raise ValueError('Expected exactly one boundary between each pair of scenes')
    end=0
    for first,last in curves:
        if not all(type(v) is int for v in (first,last)) or not end<first<=last<n:
            raise ValueError('Scene boundaries must be ordered and nonoverlapping')
        end=last
    if len({s['id'] for s in scenes})!=len(scenes):
        raise ValueError('Unique scene IDs required')
    approved(plan['audio'])
    for s in scenes:
        if any(k in s for k in ('rig','warp','bend','squash','stretch','ripple')):
            raise ValueError('Unsupported still deformation or rig: NOT ANIMATION')
        count=sum(k in s for k in ['image','video'])
        if count!=1:
            raise ValueError(f"{s['id']} needs one image or video")
        if 'image' in s:
            approved(s['image'])
        else:
            approved(s['video'])
            if not finite(s.get('at',0),0,7200):
                raise ValueError('Invalid clip offset')
            if s.get('protect'):
                raise ValueError(f"{s['id']}: protected areas are for still images only")
        if 'overlay' in s:
            approved(s['overlay'])
        if not finite(s.get('camera',.5),0,1.4) or not finite(s.get('fade',0),0,180):
            raise ValueError('Invalid camera or fade')
        for box in s.get('protect',[]):
            if (len(box)!=4 or not all(finite(v,0,1) for v in box) or box[2]<=box[0] or box[3]<=box[1]):
                raise ValueError('Invalid protected area')
        for fx in s.get('effects',[]):
            if len(fx) not in (3,4) or fx[0] not in EFFECTS or not unit_point(fx[1:3]) or (len(fx)==4 and not finite(fx[3],.1,3)):
                raise ValueError(f"{s['id']} has an invalid atmosphere effect")
        for layer in s.get('layers',[]):
            poly=layer['polygon']
            if ('video' in s or layer['action'] not in ACTIONS or not 3<=len(poly)<=64 or
                not all(unit_point(p) for p in poly) or not unit_point(layer.get('pivot',poly[0]))
                or not finite(layer.get('strength',1),.1,1.8) or type(layer.get('clear',7)) is not int or not 1<=layer.get('clear',7)<=60):
                raise ValueError(f"{s['id']} has an invalid texture layer")
            if cv.contourArea(np.float32(poly))<1e-5:
                raise ValueError(f"{s['id']} has an empty layer")
    check_clip_lengths(dict(plan,fps=fps))
    return w,h,fps,n,scenes,curves

class Scene:
    def __init__(self,desc,w,h,fps,origin,first,last,ordinal):
        self.desc,self.w,self.h,self.fps=desc,w,h,fps
        self.origin,self.first,self.last,self.ordinal=origin,first,last,ordinal
        self.process=None
        try:
            if 'video' in desc:
                clip=approved(desc['video'])
                rate='30000/1001' if fps==30000/1001 else str(fps)
                offset=desc.get('at',0)
                self.process=sp.Popen(BASE+['-threads','2',*LOCAL,'-ss',f'{offset:.9f}','-i',str(clip),
                    '-an','-map','0:v:0','-frames:v',str(last-first),
                    '-vf',f'fps={rate},trim=start_frame={first-origin},setpts=PTS-STARTPTS,scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1,format=bgr24',
                    '-f','rawvideo','pipe:1'],stdout=sp.PIPE,creationflags=FLAGS)
                self.src=None
            else:
                self.src=read_image(approved(desc['image']),w,h)
            # A polygon cut from a picture is not an independent drawing.
            self.layers=[]
            if self.src is not None:
                print('HOLD: still projection refused; pan and zoom are NOT ANIMATION',flush=True)
            self.background=None if self.src is None else self.src.copy()
            for layer in self.layers:
                layer.cut_from(self.background)
            self.field=[Field(d,w,h,ordinal*473+i*71) for i,d in enumerate(desc.get('effects',[]))]
            self.overlay=read_image(approved(desc['overlay']),w,h,True) if desc.get('overlay') else None
            self.boxes=[tuple(round(v*n) for v,n in zip(a,(w,h,w,h))) for a in desc.get('protect',[])]
            if self.overlay is not None and self.overlay.dtype!=np.uint8:raise ValueError('Expected normalized overlay')
            self.alpha=None if self.overlay is None else self.overlay[:,:,3].astype(np.float32)/255.
            self.last_small=None
            self.stats=dict(frames=0,changed=0,rgb_change=0.,independent_layers=len(self.layers),
                            effects=[fx.kind for fx in self.field],source=('clip' if self.process else 'still'))
        except BaseException:
            self.close()
            raise

    def frame(self,n):
        t=(n-self.origin+.5)/self.fps
        u=clamp((n-self.origin+.5)/(self.last-self.origin))
        if self.process:
            data=self.process.stdout.read(self.w*self.h*3)
            if len(data)!=self.w*self.h*3:
                raise RuntimeError(f"{self.desc['id']} input clip ended early at frame {n}")
            image=np.frombuffer(data,np.uint8).reshape(self.h,self.w,3).copy()
        else:
            image=self.background.copy()
        for layer in self.layers:
            layer.project(image,t,u,self.ordinal)
        for fx in self.field:
            fx.draw(image,t,u)
        camera=self.desc.get('camera',.55)
        if camera:
            phase=ease(u)
            reverse=self.ordinal%4==2
            path=(1-phase) if reverse else phase
            z=1.022+camera*.080*path
            x=self.w*(.5+.22*cos(self.ordinal*1.92))
            y=self.h*(.5+.18*sin(self.ordinal*2.4))
            A=np.float32([[z,0,(1-z)*x],[0,z,(1-z)*y]])
            image=cv.warpAffine(image,A,(self.w,self.h),flags=cv.INTER_LINEAR)
        for x0,y0,x1,y1 in self.boxes:
            image[y0:y1,x0:x1]=self.src[y0:y1,x0:x1]
        if self.overlay is not None:
            mix(image,self.overlay[:,:,:3],self.alpha)
        fade=self.desc.get('fade',0)
        if fade and n>=self.last-fade:
            value=clamp((self.last-1-n)/max(1,fade-1))
            image=cv.convertScaleAbs(image,alpha=value)
        small=cv.resize(image,(192,108),interpolation=cv.INTER_AREA)
        if self.last_small is not None:
            delta=float(cv.absdiff(small,self.last_small).mean())
            self.stats['changed']+=int(delta>.025)
            self.stats['rgb_change']+=delta
        self.last_small=small
        self.stats['frames']+=1
        return image

    def summary(self):
        d=dict(self.stats)
        d['action']='source clip' if self.process or 'video' in self.desc else 'HOLD: NOT ANIMATION'
        d['mean_frame_delta']=round(d.pop('rgb_change')/max(1,d['frames']-1),4)
        d['max_layer_displacement_px']=round(max((v.displacement for v in self.layers),default=0),2)
        return d

    def close(self,completed=False):
        if self.process:
            if completed:
                status=self.process.wait(timeout=30)
                self.process.stdout.close()
                if status!=0:raise RuntimeError(f"{self.desc['id']} failed clip decode")
            else:
                if self.process.poll() is None:self.process.kill()
                self.process.wait(timeout=15)
                self.process.stdout.close()
            self.process=None

def active(boundaries,f):
    for j,(a,b) in enumerate(boundaries):
        if f<a:return [j]
        if a<=f<b:return [j,j+1]
    return [len(boundaries)]

def render(plan,output,begin,end):
    w,h,fps,n,scenes,boundaries=validate(plan)
    source=approved(plan['audio'])
    origin=[0]+[x[0] for x in boundaries]
    ends=[x[1] for x in boundaries]+[n]
    part=approved(output,False)
    if part.exists():raise ValueError('Output already exists')
    count=end-begin
    audio=['-map','0:v:0','-an']
    if begin==0 and end==n:
        audio=LOCAL+['-i',str(source),'-map','0:v:0','-map','1:a:0','-c:a','copy']
    rate='30000/1001' if fps==30000/1001 else str(fps)
    cmd=BASE+['-f','rawvideo','-pixel_format','bgr24','-video_size',f'{w}x{h}','-framerate',rate,'-i','pipe:0',
       *audio,'-filter_threads','2','-vf','scale=out_color_matrix=bt709,format=yuv420p',
       '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:v','libx264',
       '-threads','4','-preset','veryfast','-crf','17','-video_track_timescale',str(30000 if fps==30000/1001 else fps*1000),'-movie_timescale','240000','-movflags','+faststart',str(part)]
    encoder=sp.Popen(cmd,stdin=sp.PIPE,creationflags=FLAGS)
    scenes_live={}
    summary={}
    try:
        for index in range(begin,end):
            visible=active(boundaries,index)
            for key in list(scenes_live):
                if key not in visible:
                    old=scenes_live[key]
                    old.close(True)
                    del scenes_live[key]
                    summary[scenes[key]['id']]=old.summary()
            for key in visible:
                if key not in scenes_live:
                    data=scenes[key]
                    scenes_live[key]=Scene(data,w,h,fps,origin[key],max(begin,origin[key]),min(ends[key],end),key)
                    scenes_live[key].last=ends[key]  # cut decoder, not the scene clock
                    print(f"{data['id']} [{origin[key]}, {ends[key]}) {data.get('intent','')}",flush=True)
            frames=[scenes_live[key].frame(index) for key in visible]
            if len(frames)==2:
                a,b=boundaries[visible[0]]
                factor=ease((index-a+.5)/(b-a))
                frames[0]=cv.addWeighted(frames[0],1-factor,frames[1],factor,0)
            encoder.stdin.write(frames[0].data)
        for key,scene in scenes_live.items():
            scene.close(True)
            summary[scenes[key]['id']]=scene.summary()
        encoder.stdin.close()
        if encoder.wait(timeout=180)!=0:
            raise RuntimeError('Local FFmpeg encoding failed')
        verify(part,FFP,count,rate,w,h,begin==0 and end==n,FLAGS)
        print('SCENE_REPORT '+json.dumps(dict(frame_count=count,coverage=summary,external_calls=0)),flush=True)
    finally:
        from contextlib import ExitStack
        with ExitStack() as cleanup:
            for scene in scenes_live.values():cleanup.callback(scene.close)
            if encoder.poll() is None:
                encoder.kill()
                encoder.wait(timeout=30)

def main():
    p=ArgumentParser()
    p.add_argument('project')
    p.add_argument('output')
    p.add_argument('--start',type=int,default=0)
    p.add_argument('--frames',type=int)
    p.add_argument('--dry-run',action='store_true')
    p.add_argument('--expect')
    a=p.parse_args()
    project=approved(a.project)
    if project.stat().st_size>3*1024**2:
        raise ValueError('Scene plan is too large')
    raw=project.read_bytes()
    plan=json.loads(raw.decode('utf-8-sig'))
    w,h,fps,n,scenes,boundaries=validate(plan)
    end=n if a.frames is None else a.start+a.frames
    if not 0<=a.start<end<=n:raise ValueError('Selected preview range is outside the plan')
    digest=job_digest(raw,plan,a.start,end)
    if a.dry_run:
        print(json.dumps(dict(mode='preview',jobSHA256=digest,frames=end-a.start,scenes=len(scenes),fps=fps,dims=[w,h],external_calls=0)))
    else:
        if a.expect!=digest:raise ValueError('Missing or wrong approved scene job')
        import os,tempfile
        target=approved(a.output,False)
        if target.exists():raise ValueError('Output already exists')
        with tempfile.TemporaryDirectory(dir=target.parent,prefix='.scene-') as folder:
            part=Path(folder)/'part.mp4'
            render(plan,part,a.start,end)
            if job_digest(project.read_bytes(),plan,a.start,end)!=digest:raise ValueError('Scene inputs changed')
            os.link(part,target)
if __name__=='__main__':
    try:main()
    except Exception as e:
        print(f'Scene render: {e}',file=sys.stderr,flush=True)
        sys.exit(1)
