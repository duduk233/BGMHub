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
      expect(active.track.duration_ms===50000&&active.cursor.style.left==='80%','seek uses the mix clock');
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
      view.localLibrary=false;view.cloud=true;view.cloudPrefix='https://library.invalid/';
      view.audio=t=>view.cloudPrefix+t.bgm_id+'.mp3';
      $('battle').click();
      const online=$('timeline').querySelector('.listen');
      expect(!$('timeline').querySelector('input[type=file]'),'no cloud picker');
      expect(!$('timeline').querySelector('a')&&!$('timeline').textContent.includes('保存方案'),'no handoff');
      expect($('timeline').textContent.includes('下载拼接 WAV'),'direct mix download');
      expect(document.querySelectorAll('.reason').length===4,'one reason per phase');
      expect(cuts()==='15800,10800,15800,10000','preserve fade handles');
      expect(!players.length&&!online.disabled,'no media until play');
      const gainInputs=()=>[...document.querySelectorAll('.mix-strip input[type=range]')];
      const values=()=>gainInputs().map(x=>x.value).join(',');
      const set=(input,v)=>{input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}))};
      expect(values()==='100,100,100,100'&&!document.querySelector('.mix-master input').checked,'initial levels');
      const rect=e=>e.getBoundingClientRect();
      const faders=rect(document.querySelector('.mix-faders')),output=rect(document.querySelector('.mix-master'));
      const strips=[...document.querySelectorAll('.mix-strip')];
      expect(strips.length===4&&strips.every((strip,i)=>!i||rect(strip).left>=rect(strips[i-1]).right-1),'side by side channels');
      expect(gainInputs().every((input,i)=>input.getAttribute('aria-orientation')==='vertical'&&
        getComputedStyle(input).writingMode==='vertical-lr'&&getComputedStyle(input).direction==='rtl'&&
        rect(input).height>=120&&rect(input).width>=40&&rect(input).bottom<=rect(strips[i].querySelector('.mix-percent')).top),
        'vertical faders increase upward with numeric controls below');
      expect(document.querySelector('.mix-master #fade')&&$('timeline').textContent.includes('9.6 MB'),'output information');
      expect(document.querySelector('.mix-master').contains($('fade')),'fade stays with output controls');
      expect(output.left>=faders.right||output.top>=faders.bottom,'separate output and faders');
      if(innerWidth>=1300)expect(output.left>=faders.right,'wide output to the right');
      if(innerWidth<500)expect(output.top>=faders.bottom,'narrow output below');
      const reason=document.querySelector('details.reason');
      expect(!reason.open&&!!reason.querySelector('summary'),'compact rationale');
      reason.querySelector('summary').click();
      expect(reason.open&&!!reason.querySelector('p'),'rationale body');
      reason.querySelector('summary').click();
      const fade=$('fade');
      $('continuous').click();
      expect($('mixOptions').contains(fade),'restore fade on mode change');
      $('cross').click();
      expect(document.querySelector('.mix-master #fade')===fade,'reuse same control after switching mode');
      set(gainInputs()[0],175);
      expect(document.querySelector('.mix-strip').classList.contains('boost'),'indicate raised gain');
      set(document.querySelectorAll('.mix-percent input')[1],0);
      document.querySelector('.mix-master input').click();
      const mixed=location.hash,criteria=JSON.parse(decodeURIComponent(mixed.slice(5)));
      expect(criteria.gains.join(',')==='175,0,100,100'&&criteria.normalize,'share gain and normalization');
      for(const field of [{gains:[100,100]},{gains:[100,0,100,301]},{gains:[100,0,-1,100]},{normalize:'true'}]){
        let rejected=false;
        try{openTimeline('#mix='+encodeURIComponent(JSON.stringify({...criteria,...field})))}catch{rejected=true}
        expect(rejected,'reject invalid levels');
      }
      tabs.children[1].click();
      const chosen=JSON.parse(decodeURIComponent(location.hash.slice(5)));
      expect(chosen.phases[0].bgm_id&&chosen.gains[0]===175,'share selected plan with levels');
      $('fade').value='0';$('fade').onchange();
      expect(values()==='175,0,100,100','keep levels after changing fade');
      $('drop').click();expect(values()==='0,100,100','keep levels with correct stage after removal');
      openTimeline(mixed);
      expect(values()==='175,0,100,100'&&document.querySelector('.mix-master input').checked,'load shared mix');
      openTimeline(timelineHash({...fixed,phases:[...fixed.phases,...fixed.phases,...fixed.phases]}));
      const six=gainInputs();
      expect(six.length===6&&six.every((input,i)=>rect(input).width>=40&&
        (!i||rect(input).left>=rect(six[i-1]).right)),'six independent vertical faders');
      set(six[5],300);
      expect(values()==='100,100,100,100,100,300'&&document.documentElement.scrollWidth<=document.documentElement.clientWidth,
        'sixth channel full gain fits');
      openTimeline(mixed);
      expect(!players.length&&!active&&!downloads,'no automatic download for adjusted link');
      expect(document.documentElement.scrollWidth<=document.documentElement.clientWidth,'mixer width');
      expect(['continuous','cross','battle'].every(id=>$(id).scrollWidth<=$(id).clientWidth+1),'single-line mode controls');
      document.querySelector('.mix-controls .flat').click();
      expect(location.hash==='#mix=rescue'&&values()==='100,100,100,100','reset to canonical hash');
      $('timeline').querySelector('.listen').click();
      expect(players.length===2&&active.state==='playing'&&players[1].paused,'play and preload next');
      expect(players[0].src===view.audio(byId.get(+document.querySelector('.track .listen').dataset.id)),'bound library');
      players[0].currentTime+=15;players[0].ontimeupdate();
      players[1].currentTime+=0.4;players[1].ontimeupdate();
      expect(active.position===15400&&players[0].volume===0.5&&players[1].volume===0.5,'crossfade at cut');
      $('togglePlay').click();expect(players.every(a=>a.paused),'pause overlap');
      document.querySelectorAll('.mix-jump')[2].click();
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
        for width in ((320, 390, 1024, 1360) if args.timeline else (390, 1360)):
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
