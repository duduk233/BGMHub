"""Build a standalone page. Only bundled adapter code runs; catalog contents are data."""
import json
import re
from pathlib import Path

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


def template_source(profile):
    view=text(profile/'view.js')
    player=text(WEB/'transport.js')+'\n'+text(WEB/'player.js')
    if profile.resolve()==(HUB/'libraries/miliastra').resolve():
        # DSH loads one self-contained client script. Embed the same PCM mixer here.
        client=text(HUB/'integrations/client.js')
        mixer,=re.findall(r'// BEGIN shared browser mixer\n(.*?)// END shared browser mixer',client,re.S)
        player='\n'.join([text(HUB/'integrations/stitch.js'),'const clock=ms=>time(ms);',mixer,
                          text(WEB/'sequence.js'),text(WEB/'timeline.js'),player])
    for name in re.findall(r'__([A-Z]+)__',view):
        view=view.replace(f'__{name}__',inline(json.loads(text(profile/(name.lower()+'.json')))))
    return (text(WEB/'library.html').replace('__LICENSE__',text(HUB/'LICENSE'))
            .replace('__STYLE__',text(WEB/'player.css'))
            .replace('__PLAYER__',player).replace('__VIEW__',view))


def render(doc,profile,examples=None,*,audio_prefix=None):
    if examples is None:
        example_file=profile/'queries.json'
        examples=json.loads(text(example_file)) if example_file.exists() else []
    template=template_source(profile)
    library=dump(doc)
    values={'__ENGINE__':engine_source(profile),'__LINKS__':text(WEB/'scene_links.js'),
            '__SCENES__':inline(examples),'__LIBRARY__':library.replace('<','\\u003c')}
    for marker in [*values,'__AUDIO_DIR__']:
        if template.count(marker)!=1:
            raise ValueError(f'Invalid template marker: {marker}')
    if audio_prefix is not None:
        template=template.replace("'__AUDIO_DIR__'",inline(audio_prefix))
    return library,re.sub('|'.join(values),lambda match:values[match[0]],template)
