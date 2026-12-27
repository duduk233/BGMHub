"""Build a standalone page. Only bundled adapter code runs; catalog contents are data."""
import json
import re
from html import escape
from pathlib import Path
from urllib.parse import quote

WEB=Path(__file__).resolve().parent
HUB=WEB.parent


def text(path):
    return path.read_text(encoding='utf8')


def dump(data):
    return json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':'))


def inline(data):
    return dump(data).replace('<','\\u003c')


def engine_source(profile):
    adapter=profile/'adapter.js'
    return text(HUB/'core/search.js')+'\n'+(text(adapter) if adapter.exists() else 'const BgmSearch=BgmCore;')


def template_source(profile, *, timeline=False):
    view=text(profile/'view.js')
    player=text(WEB/'transport.js')+'\n'+text(WEB/'player.js')
    game=profile.resolve()==(HUB/'libraries/miliastra').resolve()
    if game:
        # DSH loads one self-contained client script. Embed the same PCM mixer here.
        client=text(HUB/'integrations/client.js')
        mixer,=re.findall(r'// BEGIN shared browser mixer\n(.*?)// END shared browser mixer',client,re.S)
    if game or timeline:
        # A streaming-only library uses the native decks without the WAV mixer.
        controls=text(WEB/'timeline.js')
        if not game:
            controls,count=re.subn(r' *// BEGIN game export\n.*? *// END game export\n','',controls,flags=re.S)
            if count!=2:
                raise ValueError('Missing game export boundaries')
        player='\n'.join([text(HUB/'integrations/stitch.js'),'const clock=ms=>time(ms);',mixer if game else '',
                          text(WEB/'sequence.js'),controls,player])
    for name in re.findall(r'__([A-Z]+)__',view):
        view=view.replace(f'__{name}__',inline(json.loads(text(profile/(name.lower()+'.json')))))
    return (text(WEB/'library.html').replace('__LICENSE__',text(HUB/'LICENSE'))
            .replace('__STYLE__',text(WEB/'player.css'))
            .replace('__PLAYER__',player).replace('__VIEW__',view))


def collection_nav(current, collections):
    """Link sibling players without loading another catalog into this page."""
    if not collections:
        return ''
    if current not in collections or len(set(collections))!=len(collections):
        raise ValueError('曲库列表须包含当前目录，且目录名不能重复')
    links=[]
    for name in collections:
        if not name.strip() or name in ('.','..') or re.search(r'[/\\:\x00-\x1f]',name):
            raise ValueError(f'曲库名称须为同级目录名：{name!r}')
        label=escape(name)
        if name==current:
            links.append(f'<strong aria-current="page">{label}</strong>')
        else:
            links.append(f'<a href="../{quote(name)}/bgmhub.html">{label}</a>')
    return '<nav class="wrap collections" aria-label="曲库分类">'+''.join(links)+'</nav>'


def render(doc,profile,examples=None,*,audio_prefix=None,collections=(),current=None,timeline=False):
    if examples is None:
        example_file=profile/'queries.json'
        examples=json.loads(text(example_file)) if example_file.exists() else []
    template=template_source(profile,timeline=timeline)
    library=dump(doc)
    values={'__COLLECTIONS__':collection_nav(current,collections),
            '__ENGINE__':engine_source(profile),'__LINKS__':text(WEB/'scene_links.js'),
            '__SCENES__':inline(examples),'__LIBRARY__':library.replace('<','\\u003c')}
    for marker in [*values,'__AUDIO_DIR__']:
        if template.count(marker)!=1:
            raise ValueError(f'Invalid template marker: {marker}')
    if audio_prefix is not None:
        template=template.replace("'__AUDIO_DIR__'",inline(audio_prefix))
    return library,re.sub('|'.join(values),lambda match:values[match[0]],template)
