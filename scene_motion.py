"""Local projection and compositing for the animator's scene command."""
from math import cos, sin, pi
import cv2 as cv
import numpy as np

def clamp(v, lo=0., hi=1.):
    return max(lo, min(v, hi))

def ease(v):
    u=clamp(v)
    return u*u*(3-2*u)

def mix(dst, src, mask):
    if mask.ndim==2:
        mask=mask[:,:,None]
    dst[:]=np.rint(dst+(src-dst.astype(np.float32))*mask).clip(0,255).astype(np.uint8)

def stamp(image,x,y,rx,ry,color,opacity,kind='mist'):
    if opacity<.006 or rx<.75 or ry<.75:
        return
    h,w=image.shape[:2]
    left,right=max(0,int(x-rx)),min(w,int(x+rx+1))
    top,bottom=max(0,int(y-ry)),min(h,int(y+ry+1))
    if right<=left or bottom<=top:
        return
    u=(np.arange(left,right,dtype=np.float32)-x)/rx
    v=(np.arange(top,bottom,dtype=np.float32)-y)/ry
    dist=v[:,None]**2+u[None,:]**2
    if kind=='ice':
        mask=np.clip((1-dist)*2.5,0,1)*opacity
    else:
        mask=np.clip(np.exp(-3.5*dist)-.0302,0,1)*opacity
    mix(image[top:bottom,left:right],color,mask)

class Field:
    def __init__(self, description, width, height, seed):
        self.kind,self.x,self.y=description[:3]
        self.strength=description[3] if len(description)>3 else 1.
        self.w,self.h=width,height
        self.color=np.float32([229,234,237])
        self.warm=np.float32([168,219,255])
        self.random=np.random.default_rng(seed).uniform(0,1,(96,6)).astype(np.float32)

    def draw(self,frame,t,u):
        W,H=self.w,self.h
        cx,cy=self.x*W,self.y*H
        k,g=self.kind,self.strength
        if k in ('snow','dust','petals'):
            rates={'snow':(.083,.135),'dust':(.043,-.040),'petals':(.075,.091)}
            vx,vy=rates[k]
            colour=self.color if k=='snow' else self.warm
            N=65 if k=='snow' else 40
            for a,b,c,d,e,f in self.random[:N]:
                # Three camera distances produce different screen velocities,
                # sizes and focus. Particles keep their own trajectories.
                z=.65+1.8*d
                x=((a+t*vx/z+sin(t*1.3+e*9)*.021)%1.18-.09)*W
                y=((b+t*vy/z)%1.18-.09)*H
                r=(1.2+9*c*c)/z*W/1920
                opacity=(.30+.30*f)/z*g
                stamp(frame,x,y,r*(1.8 if k=='petals' else 1),r,colour,opacity,
                      'ice' if e>.48 and z>1 else 'mist')
        elif k=='steam':
            cold=np.float32([221,226,235])
            for lane in range(3):
                for j in range(10):
                    a=(j/10+t*(.50+.051*lane)+.17*lane)%1
                    column=H*(.44+.035*lane)
                    x=cx+(lane-1)*W*.013+W*(.020*sin(a*10-t*2+lane)+.019*sin(a*8+t*1.7))*a
                    y=cy-a*column
                    rx=W*(.017+a*.029)
                    ry=H*(.027+a*.025)
                    opacity=(.21+.10*sin(j*1.66+lane))*sin(pi*a)**1.05*g
                    stamp(frame,x,y,rx,ry,cold,opacity)
        elif k=='fog':
            colour=np.float32([212,202,187])
            for j,(a,b,c,d,e,f) in enumerate(self.random[:11]):
                x=((a+t*(.05+.065*c))%1.56-.28)*W
                y=cy+(b-.5)*H*.26 + sin(t+e*6)*H*.035
                rx=W*(.17+.16*d)
                ry=H*(.056+.032*c)
                stamp(frame,x,y,rx,ry,colour,(.08+.08*f)*g)
        elif k in ('window','drops'):
            for a,b,c,d,e,f in self.random[:23]:
                x=cx+(a-.5)*W*.44+sin(t*1.25+d*4)*W*.002
                y=cy+(((b+t*(.095+.7*c))%1)-.50)*H*.72
                if not 0.07*H<y<.93*H:
                    continue
                size=(2+9*e)*W/1920
                stamp(frame,x,y,size*.75,size*3,np.float32([17,52,63]),.10*g)
                stamp(frame,x-1,y+1,size*.63,size*1.3,self.color,(.31+.30*f)*g)
                if c>.58:
                    stamp(frame,x,y-size*2.5,size*.48,size*4,self.color,.12*g)
        elif k in ('fire','light','glints'):
            strength=(.27+.13*sin(t*7.5)+.09*sin(t*12.9+1.5))*g
            stamp(frame,cx,cy,W*.155,H*.25,self.warm,strength)
            if k=='fire':
                for j,(a,b,c,d,e,f) in enumerate(self.random[:23]):
                    age=(b+t*(.59+.34*d))%1
                    x=cx+(a-.5)*W*.10+sin(age*6+t+c*6)*W*.011*age
                    y=cy-H*age*.18
                    r=W*(.0025+.002*e)*(1-age*.77)
                    stamp(frame,x,y,r,r*(1.8+e),self.warm,sin(pi*age)*.72*g,'ice')
            if k=='glints':
                for a,b,c,d,e,f in self.random[:14]:
                    pulse=max(0.,sin(t*(2.3+c*2)+d*9))**7
                    stamp(frame,cx+(a-.5)*W*.23,cy+(b-.5)*H*.25,6+8*e,5+6*e,self.color,pulse*g*.53)

def direction(name,t,u,index):
    if name=='turn':
        return .010*sin(1.8*pi*u),-.012*sin(pi*u),.20*sin(pi*u),.44*sin(pi*u)
    if name=='nod':
        return .006*sin(3.3*pi*u),.020*sin(pi*u)**2,.09*sin(pi*u),-.34*sin(pi*u)
    if name=='paw':
        return .009*sin(2*pi*u),-.022*sin(pi*u),-.19*sin(pi*u),.34*sin(pi*u)
    if name=='strum':
        angle=sin(2*pi*2.6*t+index*.3)
        return .008*angle,.021*angle,.20*angle,.24*angle
    if name=='leaf':
        bend=sin(t*4.2)+.28*sin(t*10.5)
        return .005*bend,.004*bend,.10*bend,.57*bend
    if name=='fall':
        release=.51
        q=clamp((u-release)/(1-release))
        return .009*sin(5*u)+.018*q,.024*sin(pi*min(1,u/release))+q*q*.53,.16*q,.25*q
    if name=='flip':
        launch=clamp(u/.71)
        settle=clamp((u-.71)/.18)
        return -.13*ease(launch),-.075*sin(pi*launch)+.47*launch**3-.012*sin(pi*settle),\
          +.83*ease(launch),1.12*sin(launch*pi)
    if name=='wag':
        q=sin(t*9.1)
        return .006*q,0,.42*q,.52*q
    if name=='rock':
        q=sin(2*pi*u)
        return .016*q,-.008*sin(pi*u),.17*q,.23*q
    return 0,0,0,0

class MovingLayer:
    """Project a textured plane from a real pivot, blending its recovered background."""
    def __init__(self,image,config):
        self.h,self.w=image.shape[:2]
        self.action=config['action']
        xy=np.array(config['polygon'],np.float32)*[self.w,self.h]
        self.pivot=np.array(config.get('pivot',np.array(config['polygon']).mean(axis=0)))*[self.w,self.h]
        self.strength=float(config.get('strength',1.))
        lo=np.maximum([0,0],np.floor(xy.min(axis=0)).astype(int)-8)
        hi=np.minimum([self.w,self.h],np.ceil(xy.max(axis=0)).astype(int)+9)
        self.left,self.top=lo
        right,bottom=hi
        self.rect=(self.left,self.top,right,bottom)
        self.rgb=image[self.top:bottom,self.left:right].copy()
        points=np.rint(xy-lo).astype(np.int32)
        mask=np.zeros(self.rgb.shape[:2],np.uint8)
        cv.fillPoly(mask,[points],255,lineType=cv.LINE_AA)
        self.alpha=cv.GaussianBlur(mask,(0,0),1.45).astype(np.float32)/255.
        self.mask=mask
        self.clear=int(config.get('clear',7))
        self.corners=np.float32([[0,0],[right-self.left,0],[right-self.left,bottom-self.top],[0,bottom-self.top]])
        self.world=self.corners+lo
        self.extent=max(1,len(points))
        self.displacement=0.

    def cut_from(self,background):
        x0,y0,x1,y1=self.rect
        H,W=background.shape[:2]
        grow=max(self.clear+12,int(min(x1-x0,y1-y0)*.17))
        x0,y0,x1,y1=max(0,x0-grow),max(0,y0-grow),min(W,x1+grow),min(H,y1+grow)
        small=background[y0:y1,x0:x1]
        mh,mw=small.shape[:2]
        whole=np.zeros((mh,mw),np.uint8)
        a,b,c,d=self.rect
        whole[b-y0:d-y0,a-x0:c-x0]=self.mask
        # Far background behind a moving cutout is inferred from neighboring
        # pixels. Process a small plate so large holes keep a soft texture.
        diameter=self.clear*2+1
        if self.clear>1:
            whole=cv.dilate(whole,cv.getStructuringElement(cv.MORPH_ELLIPSE,(diameter,diameter)))
        den=max(1,min(mh,mw)/98.)
        size=(max(4,round(mw/den)),max(4,round(mh/den)))
        sample=cv.resize(small,size,interpolation=cv.INTER_AREA)
        cut=cv.resize(whole,size,interpolation=cv.INTER_AREA)
        cut=cv.dilate(np.uint8(cut>8)*255,np.ones((3,3),np.uint8))
        clean=cv.inpaint(sample,cut,5,cv.INPAINT_TELEA)
        clean=cv.resize(clean,(mw,mh),interpolation=cv.INTER_CUBIC)
        weight=cv.GaussianBlur(cv.dilate(whole,np.ones((5,5),np.uint8)),(0,0),2).astype(np.float32)/255.
        mix(small,clean,weight)

    def project(self,image,t,u,index):
        x,y,angle,tilt=np.array(direction(self.action,t,u,index))*self.strength
        gx,gy=x*self.w,y*self.h
        a,b=angle,tilt
        centered=self.world-self.pivot
        xx,yy=centered.T
        yaw=xx*cos(b)
        depth=xx*sin(b)
        qx=yaw*cos(a)-yy*sin(a)
        qy=yaw*sin(a)+yy*cos(a)
        if self.action=='flip':
            qy*=1-.59*ease((u-.57)/.24)
        focal=self.w*.86
        scale=focal/np.maximum(focal*.55,focal+depth)
        target=np.float32(np.stack([qx*scale+gx,qy*scale+gy],axis=-1)+self.pivot)
        self.displacement=max(self.displacement,float(np.max(np.linalg.norm(target-self.world,axis=1))))
        x0,y0,x1,y1=cv.boundingRect(target)
        # boundingRect gives width and height.
        x1,y1=x0+x1+3,y0+y1+3
        x0,y0,x1,y1=max(0,x0-3),max(0,y0-3),min(self.w,x1),min(self.h,y1)
        if x1-x0<2 or y1-y0<2:return
        H=cv.getPerspectiveTransform(self.corners,np.float32(target-[x0,y0]))
        size=(x1-x0,y1-y0)
        warped=cv.warpPerspective(self.rgb,H,size,flags=cv.INTER_LINEAR,borderMode=cv.BORDER_REPLICATE)
        alpha=cv.warpPerspective(self.alpha,H,size,flags=cv.INTER_LINEAR)
        mix(image[y0:y1,x0:x1],warped,alpha)

