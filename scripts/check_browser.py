"""Run an offline browser regression on the generated page with a fake media clock."""
import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from check import ROOT

sys.path.insert(0, str(ROOT))
from web.render import render


CHECK = r'''
<script>
try {
  const expect=(value,label)=>{if(!value)throw Error(label)};
  window.Audio=class {
    paused=true;readyState=0;
    pause(){this.paused=true;this.onpause?.()}
    play(){this.paused=false;return Promise.resolve()}
    removeAttribute(){} load(){}
  };
  view.audio=()=>'';
  apply(scenes[0].request);
  const first=document.querySelector('article');
  expect($('dock').hidden,'autoplay');
  first.querySelector('.listen').click();
  const audio=active.audio;
  expect(audio.currentTime===3&&$('clock').textContent==='0:00'&&$('length').textContent==='0:18','clip clock');
  expect($('seek').max==='18000'&&$('seek').value==='0','selector bounds');
  expect($('dock').scrollWidth<=$('dock').clientWidth,'dock width');
  expect(document.documentElement.scrollWidth<=document.documentElement.clientWidth,'page width');
  audio.readyState=4;audio.onplaying();audio.currentTime=10;audio.ontimeupdate();
  expect($('clock').textContent==='0:07','elapsed');
  $('togglePlay').click();$('seek').value=0;$('seek').dispatchEvent(new Event('input'));
  expect(audio.paused&&audio.currentTime===3,'paused rewind');
  $('togglePlay').click();audio.onplaying();audio.currentTime=21;audio.ontimeupdate();
  expect(audio.paused&&$('clock').textContent==='0:18','end');
  $('togglePlay').click();expect(audio.currentTime===3,'replay');
  audio.onerror();expect($('togglePlay').title==='重试','retry');
  $('togglePlay').click();expect(audio!==active.audio,'reload source');
  $('stop').click();expect($('dock').hidden,'close');
  first.querySelector('.chapters-toggle').click();expect(!first.querySelector('.chapters').hidden,'chapters');
  const mark=first.querySelector('.bookmark');
  if(mark.getAttribute('aria-pressed')!=='true')mark.click();
  $('preset').lastElementChild.click();$('saved').click();
  $('bookmarks').querySelector('.flat').click();expect(location.hash==='#clip=cue-A,3000,21000','bookmark');
  document.body.dataset.check='passed';
}catch(e){document.body.dataset.failure=e.message}
</script>'''


def fixture():
    doc = json.loads((ROOT / 'examples/library.json').read_bytes())
    query = json.loads((ROOT / 'examples/query.json').read_bytes())
    _, html = render(doc, ROOT / 'examples', [{'name': '示例', 'request': query}], audio_prefix='./')
    return html.replace('</body>', CHECK + '</body>')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fixture', type=Path, help='write a standalone check page for a manual browser run')
    args = parser.parse_args()
    if args.fixture:
        with args.fixture.open('x', encoding='utf8') as file:
            file.write(fixture())
        return
    browser = os.environ.get('CHROME_BIN') or shutil.which('google-chrome') or shutil.which('chromium')
    if not browser:
        raise RuntimeError('Set CHROME_BIN to a Chromium executable supporting --dump-dom')
    with TemporaryDirectory(prefix='bgmhub-browser-', ignore_cleanup_errors=True) as tmp:
        page = Path(tmp) / 'check.html'
        page.write_text(fixture(), encoding='utf8')
        for width in (390, 1360):
            result = subprocess.run([browser, '--headless', '--disable-background-networking', '--no-first-run',
                                     f'--user-data-dir={tmp}/profile-{width}', f'--window-size={width},900',
                                     '--dump-dom', page.as_uri()], timeout=45, capture_output=True, check=True)
            if not result.stdout:
                raise RuntimeError('Browser returned no DOM. Use --fixture for a manual browser run.')
            body = result.stdout.decode('utf8', 'replace').split('<body', 1)[-1].split('>', 1)[0]
            if 'data-check="passed"' not in body:
                raise RuntimeError(f'{width}px browser regression: {body[:220]}')
            print(f'{width}px: clip clock, controls, chapters and bookmarks OK')


if __name__ == '__main__':
    main()
