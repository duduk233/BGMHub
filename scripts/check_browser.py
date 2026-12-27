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
  view.audio=()=>'fixture.wav';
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


def timeline_fixture():
    profile = ROOT / 'libraries/miliastra'
    spec = json.loads((ROOT / 'core/tags.json').read_bytes())
    spec['groups'] += json.loads((profile / 'tags.json').read_bytes())['groups']
    fields = [t['id'] for t in spec['tags']] + [
        g['prefix'] + '.' + term for g in spec['groups'] for term in g['terms']]
    tracks = [dict(bgm_id=i, title=f'示例 {i}', duration_ms=60000, source={}, game_file=f'audio/{i}.wav',
                   segments=[dict(start_ms=0, end_ms=60000, values='2' * len(fields), evidence=f'听感 {i}')])
              for i in range(101, 110)]
    doc = dict(info=dict(clock='game_file_7.3', description_review=True, segments=len(tracks)), spec=spec, fields=fields, tracks=tracks)
    _, html = render(doc, profile, audio_prefix='./')
    check = r'''<script>
    try {
      const expect=(value,label)=>{if(!value)throw Error(label)};
      $('cross').click();
      expect(!$('timeline')&&$('cards').textContent.includes('第二阶段'),'one stage');
      $('battle').click();
      expect(location.hash==='#mix=rescue'&&$('timeline')&&$('cards').children.length===5,'four clips');
      expect($('timeline').querySelectorAll('.timeline-bar button').length===4,'timeline');
      const tabs=$('mixPlans'),selectedTab=()=>tabs.querySelector('[aria-selected=true]');
      expect(tabs.children.length===3&&$('mixOptions').contains(tabs)&&!$('timeline').contains(tabs),'plan navigation outside player');
      expect(tabs.getAttribute('role')==='tablist'&&selectedTab()===tabs.firstElementChild,'first plan selected');
      const key=k=>selectedTab().dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}));
      const first=tabs.firstElementChild,third=tabs.lastElementChild;
      key('ArrowLeft');
      expect(selectedTab()===third&&document.activeElement===third&&third.tabIndex===0&&first.tabIndex===-1,'wrap and focus');
      expect($('cards').getAttribute('aria-labelledby')===third.id&&third.getAttribute('aria-controls')==='cards','selected panel');
      key('ArrowRight');expect(selectedTab()===first,'wrap to first');
      key('End');expect(selectedTab()===third,'last plan');
      key('Home');expect(selectedTab()===first,'first plan');
      const sourceIds=()=>[...document.querySelectorAll('.track .listen')].map(b=>b.dataset.id);
      const initial=sourceIds();
      document.querySelectorAll('.mix-plans button')[1].click();
      expect(sourceIds().every((id,i)=>id!==initial[i]),'different cuts');
      const picks=document.querySelectorAll('.clip-choices')[1];
      picks.open=true;picks.ontoggle();
      expect(picks.querySelectorAll('.clip-option').length===5,'five options');
      const before=sourceIds(),replacement=picks.querySelector('.listen').dataset.id;
      picks.querySelector('.tonal').click();
      expect(tabs.children.length===4&&selectedTab().textContent==='我的搭配','custom plan selected');
      expect(sourceIds().every((id,i)=>id===(i===1?replacement:before[i])),'preserve neighbours');
      const customPins=JSON.parse(decodeURIComponent(location.hash.slice(5)));
      expect(customPins.phases.every((p,i)=>String(p.bgm_id)===sourceIds()[i]),'pin custom mix');
      document.querySelector('.mix-plans button').click();
      expect(location.hash==='#mix=rescue'&&initial.join()===sourceIds().join(),'return to first');
      const players=[];
      window.Audio=class {
        paused=true;readyState=4;
        constructor(){players.push(this)}
        pause(){this.paused=true;this.onpause?.()}
        play(){this.paused=false;this.onplaying?.();return Promise.resolve()}
        removeAttribute(){this.src=''} load(){}
      };
      let downloads=0;
      HTMLAnchorElement.prototype.click=function(){if(this.hasAttribute('download'))downloads++};
      expect(view.localLibrary&&!$('timeline').querySelector('input[type=file]'),'catalog without picker');
      expect(!players.length&&!active,'no autoplay');
      $('timeline').querySelectorAll('.timeline-bar button')[3].click();
      expect(active.position===40000&&active.state==='playing','start at final phase');
      expect(players.some(p=>p.src===view.audio(byId.get(+document.querySelectorAll('.track .listen')[3].dataset.id))),'local recording');
      $('stop').click();
      expect(players.every(p=>!p.src)&&!downloads,'release local sources');
      players.length=0;
      expect(document.documentElement.scrollWidth<=document.documentElement.clientWidth,'timeline width');
      const cuts=()=>[...document.querySelectorAll('#cards .track .listen')].map(b=>
        Number(b.dataset.end)-Number(b.dataset.start)).join(',');
      expect(cuts()==='15800,10800,15800,10000','fade handles');
      $('fade').value='0';$('fade').onchange();
      expect(!$('timeline').querySelector('input[type=file]'),'edit without picker');
      const hash=location.hash;
      $('continuous').click();
      expect(!$('timeline')&&phases.length===4&&!$('advanced').hidden,'continuous mode');
      expect(tabs.hidden&&!tabs.childElementCount&&!$('cards').hasAttribute('role'),'clear plan navigation');
      openTimeline(hash);
      expect(cuts()==='15000,10000,15000,10000'&&!active,'share direct cuts without autoplay');
      const fixed={tracks:'any',crossfade_ms:633,phases:[{ms:1000,bgm_id:101,at_ms:0},{ms:2000,bgm_id:101,at_ms:3000}]};
      openTimeline(timelineHash(fixed));
      expect(tabs.hidden&&!$('cards').hasAttribute('aria-labelledby'),'no tabs for one pinned mix');
      expect(location.hash===timelineHash(fixed)&&cuts()==='1633,2000','pinned link and custom fade');
      expect([...document.querySelectorAll('#cards .track .listen')].map(b=>b.dataset.start).join(',')==='0,3000','source positions');
      openTimeline(hash);
      $('q').value='101';search();
      expect(!$('timeline')&&$('cards').textContent.includes('相邻换曲'),'restricted tracks');
      $('reset').click();$('new').click();
      expect(!!$('timeline'),'create two stages');
      view.localLibrary=false;view.cloud=true;view.audio=t=>`https://library.invalid/${t.bgm_id}.mp3`;
      $('battle').click();
      const online=$('timeline').querySelector('.listen');
      expect(!$('timeline').querySelector('input[type=file]'),'no cloud picker');
      const target=new URL($('timeline').querySelector('a').href);
      expect(target.origin==='http://127.0.0.1:18773'&&target.hash.startsWith('#mix='),'local handoff');
      const pinned=JSON.parse(decodeURIComponent(target.hash.slice(5)));
      const buttons=[...document.querySelectorAll('#cards .track .listen')];
      expect(pinned.crossfade_ms===800&&pinned.phases.length===buttons.length&&pinned.phases.every((p,i)=>
        p.bgm_id===+buttons[i].dataset.id&&p.at_ms===+buttons[i].dataset.start),'keep all source positions');
      openTimeline(target.hash);expect(cuts()==='15800,10800,15800,10000','pinned replay');
      expect(!players.length&&!online.disabled,'no media until play');
      $('timeline').querySelector('.listen').click();
      expect(players.length===2&&active.state==='playing'&&players[1].paused,'play and preload next');
      expect(players[0].src===view.audio(byId.get(+document.querySelector('.track .listen').dataset.id)),'bound library');
      players[0].currentTime+=15;players[0].ontimeupdate();
      players[1].currentTime+=0.4;players[1].ontimeupdate();
      expect(active.position===15400&&players[0].volume===0.5&&players[1].volume===0.5,'crossfade at cut');
      $('togglePlay').click();expect(players.every(a=>a.paused),'pause overlap');
      $('timeline').querySelectorAll('.timeline-bar button')[2].click();
      expect(active.position===25000&&active.state==='paused','seek across tracks');
      $('stop').click();expect(players.every(a=>!a.src),'release cloud tracks');
      document.querySelector('.track .listen').click();
      expect(active.audio.src.startsWith('https://library.invalid/')&&!downloads,'play a single library clip');
      $('stop').click();
      document.body.dataset.check='passed';
    }catch(e){document.body.dataset.failure=e.message}
    </script>'''
    return html.replace('</body>', check + '</body>')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fixture', type=Path, help='write a standalone check page for a manual browser run')
    parser.add_argument('--timeline', action='store_true', help='use the Miliastra cross-track test page')
    args = parser.parse_args()
    page_html = timeline_fixture() if args.timeline else fixture()
    if args.fixture:
        with args.fixture.open('x', encoding='utf8') as file:
            file.write(page_html)
        return
    browser = os.environ.get('CHROME_BIN') or shutil.which('google-chrome') or shutil.which('chromium')
    if not browser:
        raise RuntimeError('Set CHROME_BIN to a Chromium executable supporting --dump-dom')
    with TemporaryDirectory(prefix='bgmhub-browser-', ignore_cleanup_errors=True) as tmp:
        page = Path(tmp) / 'check.html'
        page.write_text(page_html, encoding='utf8')
        for width in (390, 1360):
            result = subprocess.run([browser, '--headless', '--disable-background-networking', '--no-first-run',
                                     f'--user-data-dir={tmp}/profile-{width}', f'--window-size={width},900',
                                     '--dump-dom', page.as_uri()], timeout=45, capture_output=True, check=True)
            if not result.stdout:
                raise RuntimeError('Browser returned no DOM. Use --fixture for a manual browser run.')
            body = result.stdout.decode('utf8', 'replace').split('<body', 1)[-1].split('>', 1)[0]
            if 'data-check="passed"' not in body:
                raise RuntimeError(f'{width}px browser regression: {body[:220]}')
            print(f'{width}px: {"timeline" if args.timeline else "clip player"} OK')


if __name__ == '__main__':
    main()
