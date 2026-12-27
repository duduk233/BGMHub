"""Portable listening protocol: half-open blocks, raw mono PCM, explicit unknown grades."""
import hashlib
import io
import wave


def check(ok,why):
    if not ok:
        raise ValueError(why)


def blocks(start,end,*,maximum=20000,minimum=8000):
    check(0<minimum<=maximum//2 and 0<=start<=end,'invalid block limits')
    while start<end:
        stop=min(end,start+maximum)
        if 0<end-stop<minimum:
            stop=end-minimum
        yield start,stop
        start=stop


def validate(answer,job,*,require_peak=False):
    length=job['end_ms']-job['start_ms']
    check(isinstance(answer,dict) and answer.get('task')==job['task'] and type(answer.get('heard_ms')) is int
          and answer['heard_ms']==length and isinstance(answer.get('segments'),list),'wrong task or partial audio')
    if job.get('kind')=='silence' or 'silence' in answer:
        check(job.get('kind')=='silence' and answer.get('silence') is True and answer['segments']==[]
              and set(answer)=={'task','heard_ms','silence','segments'},'silence control failed')
        return
    check(set(answer)=={'task','heard_ms','segments'}|({'peak_ms'} if require_peak else set()),'unexpected answer fields')
    if require_peak:
        peak=answer['peak_ms']
        check(peak is None or type(peak) is int and 0<=peak<length,'invalid local peak')
    last=0
    for s in answer['segments']:
        check(isinstance(s,dict) and set(s)=={'start_ms','end_ms','values','evidence'},'unexpected segment fields')
        a,b,v=s['start_ms'],s['end_ms'],s['values']
        check(type(a) is type(b) is int and last==a<b<=length,'gap, overlap or overflow')
        check(isinstance(v,str) and len(v)==len(job['fields']) and set(v)<=set('012?'),'invalid grades')
        check(isinstance(s['evidence'],str) and s['evidence'].strip() and set(v)!={'?'},'missing evidence')
        last=b
    check(last==length,'incomplete coverage')


def anonymous_wav(data,rate=24000):
    buf=io.BytesIO()
    with wave.open(buf,'wb') as wav:
        wav.setparams((1,2,rate,0,'NONE','NONE'))
        wav.writeframes(data)
    return buf.getvalue()


def check_anonymous_wav(raw,pcm_sha256,duration_ms,rate=24000):
    pcm=raw[44:]
    check(pcm and len(pcm)%2==0 and hashlib.sha256(pcm).hexdigest()==pcm_sha256 and raw==anonymous_wav(pcm,rate)
          and round(len(pcm)*1000/(2*rate))==duration_ms,'invalid anonymous WAV')
    return len(pcm)//2


REVIEW_TEXT=('feeling','scene','scene_note','entry','exit')


def validate_full_review(tracks,*,alignment_only=()):
    """Require complete, ordered album-clock reviews. Exceptions must be registered by the caller."""
    def text(s):
        return isinstance(s,str) and bool(s.strip())
    check(bool(tracks),'no reviewed tracks')
    exceptions=set(alignment_only)
    count=0
    for track in tracks:
        uid=track.get('id',track.get('bgm_id'))
        check(text(track.get('arc')),f'{uid}: missing arc')
        cursor=0
        for n,segment in enumerate(track['segments'],1):
            where=f'{uid} #{n}'
            a,b=segment['start_ms'],segment['end_ms']
            check(type(a) is type(b) is int and cursor==a<b,where+' invalid interval')
            cursor=b
            if segment.get('alignment_only'):
                key=(uid,a,b)
                check(key in exceptions,where+' unexpected alignment interval')
                exceptions.remove(key)
                continue
            for key in ('evidence',*REVIEW_TEXT):
                check(text(segment.get(key)),where+' missing '+key)
            check('risk' in segment and (segment['risk'] is None or text(segment['risk'])),where+' missing risk')
            count+=1
        check(cursor==track['duration_ms'] and cursor>0,f'{uid}: incomplete coverage')
    check(not exceptions,'missing registered alignment interval')
    return count
