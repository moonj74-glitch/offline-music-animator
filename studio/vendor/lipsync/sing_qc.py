"""Local comparison frames and checks for the rendered file."""
import numpy as np
import cv2 as cv
import subprocess as sp
import json


def alignment(reference, decoded, rate, lossless):
    """Compare PCM in the time domain. Never infer lip quality from waveform agreement."""
    if decoded.shape[1]!=reference.shape[1] or not len(decoded):
        raise ValueError('Audio channel count or duration changed')
    n=len(reference)
    if lossless:
        if not np.array_equal(reference,decoded):
            raise ValueError('Lossless audio did not round-trip')
        return dict(audioCheck='sample-exact',audioLagSamples=0)
    if not n-1<=len(decoded)<=n+2048:
        raise ValueError('Unexpected decoded sample count')
    n=min(len(decoded),n)
    # Select the most energetic channel to avoid cancellation in stereo.
    c=np.argmax(np.var(reference.astype(float),axis=0))
    x=reference[:n,c].astype('float64')
    y=decoded[:n,c].astype('float64')
    x-=x.mean()
    y-=y.mean()
    if np.std(x)<2:
        if np.std(y)>8:
            raise ValueError('Unexpected signal during silence')
        return dict(audioCheck='too quiet to measure lag',audioLagSamples=None)
    size=1<<(2*n-1).bit_length()
    corr=np.fft.irfft(np.fft.rfft(y,size)*np.conj(np.fft.rfft(x,size)),size)
    corr/=max(1,np.linalg.norm(x)*np.linalg.norm(y))
    radius=min(n-1,rate//4)
    window=np.concatenate([corr[-radius:],corr[:radius+1]])
    best=int(np.argmax(window))-radius
    if corr[0]<.90 or (abs(best)>rate*.002 and corr[best]-corr[0]>.01):
        raise ValueError('Waveform mismatch or displaced audio. Inspect the source.')
    return dict(audioCheck='AAC waveform',audioLagSamples=best,zeroLagCorrelation=round(float(corr[0]),6))


def audit(probe,ff,local,flags,p,pcm,rate):
    path=p['output']
    data=json.loads(sp.check_output(probe+['-count_frames',path],timeout=60,**flags))
    v,a=data['streams']
    if (v['codec_type']!='video' or int(v['nb_read_frames'])!=p['frames'] or a['codec_type']!='audio'
        or int(a['sample_rate'])!=rate or a['channels']!=pcm.shape[1]
        or any(abs(float(s['start_time']))>.001 or abs(float(s['duration'])-p['frames']/p['fps'])>.002 for s in (v,a))):
        raise ValueError('Invalid output streams')
    times=json.loads(sp.check_output(probe[:-1]+['-select_streams','v:0','-show_entries',
                     'frame=best_effort_timestamp_time',path],timeout=60,**flags))['frames']
    if len(times)!=p['frames'] or any(abs(float(f['best_effort_timestamp_time'])-i/p['fps'])>.0001
                                     for i,f in enumerate(times)):
        raise ValueError('Missing or irregular picture timestamp')
    # Decode both streams with strict error handling. Allow AAC end padding only.
    raw=sp.check_output(ff+local+['-i',path,'-map','0:v:0','-f','null', '-',
                         '-map','0:a:0','-f','s16le','pipe:1'],timeout=60,**flags)
    decoded=np.frombuffer(raw,'<i2').reshape(-1,pcm.shape[1])
    return dict(ptsChecked=len(times),**alignment(pcm,decoded,rate,p.get('lossless',False)))


class Comparison:
    """Two identical crops, one audio source, frame-indexed review overlays."""
    def __init__(self,p,rig,pcm,poses):
        from PIL import Image, ImageDraw, ImageFont
        self.n=p['frames']
        self.fps=p['fps']
        self.poses=poses
        self.h,self.w=rig.source.shape[:2]
        size=min(self.h,self.w,int(rig.span*2.38))
        cx=int((p['line'][0][0]+p['line'][-1][0])/2)
        cy=int(np.mean([q[1] for q in p['line']]))
        self.left=int(np.clip(cx-.5*size,0,self.w-size))
        self.top=int(np.clip(cy-.70*size,0,self.h-size))
        self.size=size
        canvas=Image.new('RGB',(1920,1080),'#10171d')
        draw=ImageDraw.Draw(canvas)
        font=lambda sz: ImageFont.truetype(r'C:\Windows\Fonts\seguisb.ttf',sz)
        for x,letter,label,color in [(40,'A','Source','#b2c3cf'),(972,'B','Singing test','#70e1c0')]:
            draw.rounded_rectangle((x,22,x+44,66),8,fill=color)
            draw.text((x+22,43),letter,fill='#10171d',anchor='mm',font=font(26))
            draw.text((x+60,41),label,fill='white',anchor='lm',font=font(30))
        draw.text((1880,43),f'{self.fps} FPS    /    {self.n} FRAMES',anchor='rm',fill='#a9b9c5',font=font(21))
        draw.text((40,960),'Audio',fill='#c1cfda',font=font(23),anchor='lm')
        draw.text((40,1026),'Jaw',fill='#70e1c0',font=font(23),anchor='lm')
        self.canvas=cv.cvtColor(np.array(canvas),cv.COLOR_RGB2BGR)
        self.x0,self.x1=164,1610
        wave=np.max(np.abs(pcm.astype('float32')),axis=1)
        scale=max(1,float(wave.max()))
        for j,block in enumerate(np.array_split(wave,self.x1-self.x0)):
            height=round(26*float(block.max(initial=0))/scale)
            cv.line(self.canvas,(self.x0+j,960-height),(self.x0+j,960+height),(150,133,119),1)
        graph=np.array([(self.pos(i),1044-round(o*40)) for i,(o,_) in enumerate(poses)],np.int32)
        cv.polylines(self.canvas,[graph],False,(192,225,112),3,cv.LINE_AA)

    def pos(self,i):
        return round(self.x0+(i+.5)*(self.x1-self.x0)/self.n)

    def frame(self,i,before,after):
        out=self.canvas.copy()
        for x,img in [(40,before),(972,after)]:
            # Use the same 908 x 820 crop on both sides.
            y=self.top+round(self.size*.045)
            crop=img[y:y+round(self.size*820/908),self.left:self.left+self.size]
            out[90:910,x:x+908]=cv.resize(crop,(908,820),interpolation=cv.INTER_AREA)
        x=self.pos(i)
        cv.line(out,(x,926),(x,1055),(109,197,255),3,cv.LINE_AA)
        cv.circle(out,(x,1044-round(self.poses[i][0]*40)),6,(109,197,255),-1,cv.LINE_AA)
        cv.putText(out,f'{i:03d}',(1672,990),cv.FONT_HERSHEY_DUPLEX,2,(248,243,235),3,cv.LINE_AA)
        cv.putText(out,'FRAME INDEX',(1670,1033),cv.FONT_HERSHEY_SIMPLEX,.66,(197,183,171),1,cv.LINE_AA)
        return out
