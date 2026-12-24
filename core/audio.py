"""Read local audio without modifying it. M series uses the end of each 100 ms cell."""
import hashlib
import math
import os
import re
import subprocess


def sha256(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda:f.read(1<<20),b''):
            h.update(chunk)
    return h.hexdigest()


def quantize(levels):
    """Keep cell indices; the first complete 400 ms window ends at index 3."""
    return [None if i<3 or v is None or not math.isfinite(v) else round(10*v)
            for i,v in enumerate(levels)]


def measure(path):
    filters='asetpts=N/SR/TB,ebur128=metadata=1,ametadata=print:key=lavfi.r128.M:file=-'
    result=subprocess.run([os.environ.get('FFMPEG') or 'ffmpeg','-nostdin','-xerror','-v','error',
        '-nostats','-protocol_whitelist','file,pipe','-i',str(path),'-map','0:a:0','-af',filters,
        '-progress','pipe:2','-f','null','-'],capture_output=True,encoding='utf8',errors='replace')
    ends=re.findall(r'^out_time_us=(\d+)$',result.stderr,re.M)
    if result.returncode or not ends or int(ends[-1])<1000:
        raise ValueError(f'无法解码 {path}: {result.stderr[-400:]}')
    duration=int(ends[-1])//1000
    series=[None]*(duration//100)
    for cell in result.stdout.split('frame:')[1:]:
        i=int(cell.split()[0])
        value=re.search(r'lavfi\.r128\.M=(\S+)',cell)
        if 0<=i<len(series) and value:
            series[i]=float(value[1])
    if duration>=400 and 'lavfi.r128.M=' not in result.stdout:
        raise ValueError(f'缺少 R128 数据：{path}')
    return duration,quantize(series)
