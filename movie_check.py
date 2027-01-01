"""Validate staged output against the approved frame clock."""
import json,subprocess as sp,sys
from fractions import Fraction

def verify(path,exe,count,fps,w,h,sound=True,flags=0,copied=False):
    # copied: the song was passed through untouched, so it may be longer or shorter than the picture.
    raw=sp.check_output([str(exe),'-v','error','-count_frames','-show_entries',
        'stream=codec_name,codec_type,width,height,avg_frame_rate,nb_read_frames,nb_frames,start_pts,duration_ts,time_base,sample_rate',
        '-of','json',str(path)],creationflags=flags,timeout=1800,stderr=sp.PIPE)
    streams=json.loads(raw)['streams']
    video=[s for s in streams if s.get('codec_type')=='video']
    audio=[s for s in streams if s.get('codec_type')=='audio']
    if len(video)!=1 or int(video[0].get('nb_read_frames',video[0].get('nb_frames',-1)))!=count:
        raise RuntimeError('Decoded picture length differs from plan')
    if len(audio)!=int(sound) or len(streams)!=1+int(sound):
        raise RuntimeError('Unexpected or missing movie sound/streams')
    v=video[0]
    rate=Fraction(str(fps))
    length=count/rate
    def duration(s):
        if int(s.get('start_pts',-1))!=0: raise RuntimeError('Stream does not start at zero')
        return int(s['duration_ts'])*Fraction(s['time_base'])
    if (v.get('width'),v.get('height'))!=(w,h) or Fraction(v['avg_frame_rate'])!=rate:
        raise RuntimeError('Wrong movie dimensions or rate')
    if duration(v)!=length or int(v.get('nb_read_frames',-1))!=count:
        raise RuntimeError('Movie length or decoded frame count mismatch')
    if sound:
        a=audio[0]
        hz=int(a['sample_rate'])
        if hz<=0 or (not copied and abs(duration(a)-length)>Fraction(1,2*hz)):
            raise RuntimeError('Sound length differs from picture clock')
        if int(a.get('nb_read_frames',0))<=0:raise RuntimeError('Empty sound stream')
    # Counts and duration tags can survive a damaged stream. Check the decoded clock.
    rows=sp.check_output([str(exe),'-v','error','-show_frames','-show_entries',
        'frame=media_type,pts,nb_samples','-of','compact=p=0:nk=0',str(path)],
        creationflags=flags,timeout=1800,stderr=sp.PIPE)
    pictures=samples=0
    vt=Fraction(v['time_base'])
    at=Fraction(a['time_base']) if sound else None
    for row in rows.decode('utf8').splitlines():
        fields=dict(p.split('=',1) for p in row.split('|') if '=' in p)
        if fields.get('media_type')=='video':
            if int(fields['pts'])*vt!=pictures/rate:raise RuntimeError('Skipped or repeated picture timestamp')
            pictures+=1
        elif fields.get('media_type')=='audio':
            if not sound or (not copied and int(fields['pts'])*at!=Fraction(samples,hz)):raise RuntimeError('Noncontiguous sound')
            samples+=int(fields['nb_samples'])
    # AAC can end inside its last decoded block. The track duration above must still be exact.
    if sound and a.get('codec_name')=='aac' and 0<=samples-round(length*hz)<1024:
        samples=round(length*hz)
    # At an exact half sample either neighbouring count is equally close.
    if pictures!=count or (sound and not copied and abs(samples-length*hz)>Fraction(1,2)):
        raise RuntimeError('Decoded picture or sound length mismatch')
    return dict(frames=count,seconds=float(length),audioSeconds=float(duration(audio[0])) if sound else None)

if __name__=='__main__':
    path,exe,n,fps,w,h,*mode=sys.argv[1:]
    try:print(json.dumps(verify(path,exe,int(n),fps,int(w),int(h),mode!=['silent'])))
    except FileNotFoundError:sys.exit(3)  # no ffprobe: nothing was checked
