"""One directory, one portable library; no network or model calls."""
import hashlib
import json
from pathlib import Path

if __package__=='libraries.local':
    from core.audio import measure,sha256
    from core.annotation import REVIEW_TEXT,validate_full_review
else:
    from ...core.audio import measure,sha256
    from ...core.annotation import REVIEW_TEXT,validate_full_review

FORMATS={'.mp3','.wav','.flac','.ogg','.opus','.m4a','.aac','.webm'}
DEFAULT_SPEC=Path(__file__).resolve().parents[2]/'core/tags.json'


def read(path):
    try:
        return json.loads(path.read_text(encoding='utf-8-sig'))
    except json.JSONDecodeError as exc:
        raise ValueError(f'{path} 第 {exc.lineno} 行第 {exc.colno} 列：{exc.msg}') from exc


def fields_for(spec):
    groups=spec.get('groups',[])
    if len({g['prefix'] for g in groups})!=len(groups) or any(
            g.get('aliases') or g.get('use')=='energy' for g in groups):
        raise ValueError('标签组前缀必须唯一，别名和能量须在单个标签上声明')
    fields=[t['id'] for t in spec['tags']]
    fields.extend(g['prefix']+'.'+w for g in spec.get('groups',[]) for w in g['terms'])
    names={}
    for key in fields:
        if not key or key in ('__proto__','constructor','prototype'):
            raise ValueError(f'无效标签：{key}')
        for name in (key,key.split('.')[-1]):
            if not name or names.setdefault(name,key)!=key:
                raise ValueError(f'标签简称冲突：{name}')
    for t in spec['tags']:
        if not isinstance(t.get('aliases',[]),list):
            raise ValueError('别名须为数组')
        for name in t.get('aliases',[]):
            if not isinstance(name,str) or not name or names.setdefault(name,t['id'])!=t['id']:
                raise ValueError(f'标签别名冲突：{name}')
    if len(fields)!=len(set(fields)) or sum(t.get('use')=='energy' for t in spec['tags'])>1:
        raise ValueError('重复标签或能量字段')
    return fields


def segments(rows,fields,duration):
    result=[]
    cursor=0
    for row in rows:
        a,b=row['start_ms'],row['end_ms']
        if type(a)!=int or type(b)!=int or not cursor<=a<b<=duration:
            raise ValueError(f'时间越界、乱序或重叠：{a}–{b}')
        values=row['values']
        if not isinstance(values,dict) or not set(values)<=set(fields) or any(
                str(v) not in ('0','1','2','?') for v in values.values()):
            raise ValueError(f'未知字段或档位：{values}')
        span=dict(start_ms=a,end_ms=b,values=''.join(str(values.get(k,'?')) for k in fields),
                  evidence=row.get('evidence',''))
        if row.get('boundary') in ('block','listener','track'):
            span['boundary']=row['boundary']
        for key in (*REVIEW_TEXT,'risk'):
            if key in row:
                value=row[key]
                if not (key=='risk' and value is None) and not isinstance(value,str):
                    raise ValueError(f'听感字段 {key} 须为文本')
                span[key]=value
        result.append(span)
        cursor=b
    return result


def fingerprint(spec,tracks):
    return hashlib.sha256(json.dumps([spec,tracks],sort_keys=True).encode()).hexdigest()


def catalog(root,spec_path=DEFAULT_SPEC,cache=None):
    spec=read(spec_path)
    if not isinstance(spec,dict) or not isinstance(spec.get('tags'),list):
        raise ValueError(f'词表需要 tags 数组：{spec_path}')
    fields=fields_for(spec)
    tracks=[]
    ids=set()
    measured={} if cache is None else dict(cache)
    for path in sorted(root.rglob('*')):
        if path.suffix.lower() not in FORMATS or not path.is_file() or not path.resolve().is_relative_to(root):
            continue
        rel=path.relative_to(root).as_posix()
        digest=sha256(path)
        side=path.with_name(path.name+'.bgm.json')
        if not side.resolve().is_relative_to(root):
            raise ValueError(f'标注指向曲库目录外：{side}')
        data=read(side) if side.exists() else {}
        if (not isinstance(data,dict) or not isinstance(data.get('source',{}),dict)
                or any(not isinstance(data.get(k,[]),list) for k in ('segments','repeats'))):
            raise ValueError(f'标注需要 JSON 对象，segments 和 repeats 为数组、source 为对象：{side}')
        if data.get('sha256',digest)!=digest:
            raise ValueError(f'音源与标注不符：{rel}')
        uid=data.get('id',hashlib.sha256(rel.encode()).hexdigest()[:12])
        if not isinstance(uid,str) or not uid or uid!=uid.strip() or not uid.isprintable() or uid in ids:
            raise ValueError(f'重复或无效 ID：{uid}')
        ids.add(uid)
        old=measured.get(digest)
        try:
            duration,levels=(old['duration_ms'],old['loudness']) if old else measure(path)
            spans=segments(data.get('segments',[]),fields,duration)
            repeats=segments(data.get('repeats',[]),fields,duration)
        except FileNotFoundError as exc:
            raise ValueError('找不到 FFmpeg，请检查 PATH 或 FFMPEG 环境变量') from exc
        except (KeyError,TypeError,ValueError) as exc:
            raise ValueError(f'{rel}：{exc}') from exc
        source={'album':path.parent.name if path.parent!=root else '',**data.get('source',{})}
        if 'version' in spec.get('sourceFields',[]) and not isinstance(source.get('version',''),str):
            raise ValueError(f'版本号须为文本：{rel}')
        if not isinstance(data.get('title',path.stem),str) or any(
                not isinstance(source.get(k,''),str) for k in ('album','category')):
            raise ValueError(f'曲名、专辑和分类须为文本：{rel}')
        tracks.append(dict(id=uid,title=data.get('title',path.stem),source=source,source_file=rel,
            sha256=digest,duration_ms=duration,playable_ms=duration,loudness=levels,
            segments=spans))
        if 'arc' in data:
            if not isinstance(data['arc'],str):
                raise ValueError(f'全曲走向须为文本：{rel}')
            tracks[-1]['arc']=data['arc']
        if 'filter_windows' in data:
            windows=data['filter_windows']
            if not isinstance(windows,dict):
                raise ValueError(f'排除依据须为对象：{rel}')
            for key,entries in windows.items():
                if key not in {str(i) for i in range(len(fields))} or not isinstance(entries,list):
                    raise ValueError(f'无效排除依据：{rel}')
                for w in entries:
                    if (not isinstance(w,dict) or set(w)!={'start_ms','end_ms'}
                            or not all(type(v) is int for v in w.values())
                            or not 0<=w['start_ms']<w['end_ms']<=duration):
                        raise ValueError(f'排除区间越界：{rel}')
            tracks[-1]['filter_windows']=windows
        if repeats:
            tracks[-1]['repeats']=repeats
        measured[digest]=tracks[-1]
    if not tracks:
        raise ValueError(f'没有支持的音频：{root}')
    if spec.get('requireFullReview'):
        validate_full_review(tracks)
    info=dict(name=root.name,format='bgmhub-local-1',fingerprint=fingerprint(spec,tracks),tracks=len(tracks),
              segments=sum(len(t['segments']) for t in tracks))
    return dict(info=info,fields=fields,spec=spec,tracks=tracks,
                default_ms=min(25000,min(t['duration_ms'] for t in tracks)))
