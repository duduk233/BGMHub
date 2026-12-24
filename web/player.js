const api=BgmSearch.prepare(doc),byId=new Map(doc.tracks.map(t=>[api.idOf(t),t]));
const examples=__SCENES__;
const view=libraryView(doc,examples,'__AUDIO_DIR__');
const libraryLinks=sceneLinks(doc,api,examples),scenes=libraryLinks.scenes;
const $=id=>document.getElementById(id), audio=$('audio');
// Bookmarks are a view filter. Never add them to a query or a saved evidence record.
const bookmarkKey='bgmhub:tracks:'+JSON.stringify([doc.info.format,doc.info.catalog,view.name]);
let bookmarks=new Set(),savedOnly=false;
try{
  const ids=JSON.parse(localStorage.getItem(bookmarkKey)??'[]');
  if(Array.isArray(ids))bookmarks=new Set(ids.filter(id=>byId.has(id)));
}catch{} // A sandboxed file viewer can deny access to browser storage.
function updateBookmarks(){
  $('savedCount').textContent=bookmarks.size||'';
  $('saved').setAttribute('aria-pressed',String(savedOnly));
  $('saved').title=savedOnly?'显示所有匹配曲目':'只看收藏曲目';
}
function markButton(b,id,title){
  const saved=bookmarks.has(id);
  icon(b,'mark',(saved?'取消收藏 ':'收藏 ')+title);
  b.setAttribute('aria-pressed',String(saved));
}
function toggleBookmark(id,title){
  if(bookmarks.has(id))bookmarks.delete(id);else bookmarks.add(id);
  try{localStorage.setItem(bookmarkKey,JSON.stringify([...bookmarks]))}
  catch{notify('浏览器限制了存储，本次收藏仅在当前页面有效')}
  updateBookmarks();
  if(savedOnly){search();return}
  for(const b of document.querySelectorAll('.bookmark'))if(b.dataset.id===String(id))markButton(b,id,title);
}
const el=(parent,tag,text='',cls='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;parent.append(e);return e};
const btn=(p,text,fn,cls='',pressed=null)=>{const b=el(p,'button',text,cls);b.onclick=fn;if(pressed!==null)b.setAttribute('aria-pressed',String(pressed));return b};
const audition=(p,text,fn,cls='')=>view.audio?btn(p,text,fn,cls):el(p,'span',text.replace(/^▶ 听?/,''),'flag');
const sec=n=>String(Number((n/1000).toFixed(3))), time=n=>Math.floor(n/60000)+':'+(Math.floor(n/1000)%60).toString().padStart(2,'0')+(n%1000?'.'+String(n%1000).padStart(3,'0').replace(/0+$/,''):'');
const short=k=>k.split('.').at(-1), range=(a,b)=>time(a)+' – '+time(b);
const contextTags=doc.spec.tags.filter(t=>t.context_ms>0);
const reserve=doc.spec.tags.filter(t=>t.use==='reserve').map(({id})=>{
  const i=doc.fields.indexOf(id);
  const count=doc.tracks.filter(t=>t.segments.some(s=>s.values[i]==='1'||s.values[i]==='2')).length;
  return {word:short(id),count};
});
const kinds={must:'必须',prefer:'偏好',exclude:'排除'}, guide={must:'每项需覆盖本阶段 80%。未知或分歧可能影响达标的片段另列待判。',prefer:'按出现时长和主次排序，不删除未命中项。',exclude:'任一相关判断听出即剔除。其余候选仍需人工确认。'};
const names={emotion:'情绪',motion:'动势',atmosphere:'氛围',perception:'听觉细节',timbre:'听似音色',...view.groups};
const defaults=()=>({ms:doc.default_ms??25000,energy:null,must:[],prefer:[],exclude:[]});
const templates=view.shortcuts??scenes.slice(0,6).map(s=>[s.name,s.request]);
let phases=[],index=0,mode='prefer',hits=[],shown=0,active=null,serial=0,request=null,currentScene=null,previous=null;
const icon=(parent,name,label)=>{
  parent.title=label;parent.setAttribute('aria-label',label);
  if(!parent.firstElementChild)parent.innerHTML='<svg aria-hidden="true"><use/></svg>';
  parent.firstElementChild.firstElementChild.setAttribute('href','#'+name);
};
let toastTimer;
function notify(text){
  clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;
  toastTimer=setTimeout(()=>{$('toast').hidden=true},2400);
}
document.title=`BGMHub · ${view.name}`;
if(view.intro){$('intro').hidden=false;$('intro').textContent=view.intro}
if(!view.audio){$('shape').parentElement.parentElement.hidden=true}
$('stats').textContent=`${doc.tracks.length} 首`;$('stats').title=view.name;
updateBookmarks();
$('saved').onclick=()=>{savedOnly=!savedOnly;updateBookmarks();search()};
$('version').textContent=`${view.name} · ${doc.tracks.length} 首 · ${doc.info.segments} 段${view.note?' · '+view.note:''}`;
$('scene').parentElement.hidden=!scenes.length;
$('energy').parentElement.hidden=!api.energyField;
$('modes').hidden=$('terms').hidden=!doc.fields.length;
$('info').onclick=()=>$('about').showModal();
function sheet(open){$('filters').setAttribute('aria-expanded',String(open))}
$('filters').onclick=()=>sheet($('filters').getAttribute('aria-expanded')!=='true');
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||$('about').open)return;
  if(e.key==='/'&&!e.target.matches('input,select,textarea,[contenteditable]')){e.preventDefault();$('q').focus();$('q').select()}
  if(e.key==='Escape'&&!e.target.matches('select,input[type=search]')){
    if($('filters').getAttribute('aria-expanded')==='true'){sheet(false);$('filters').focus()}
    else if(active)halt();
  }
});
if(api.sourceFields.includes('category'))for(const cat of [...new Set(doc.tracks.map(t=>t.source?.category).filter(Boolean))].sort())el($('category'),'option',cat).value=cat;
$('category').parentElement.hidden=$('category').options.length===1;
function apply(input,keepLocation=false){
  const req=libraryLinks.form(input);phases=req.phases;index=0;mode='prefer';
  $('ranking').value=req.ranking??'';
  $('q').value=req.query;$('at').value=req.at_ms==null?'':sec(req.at_ms);$('category').value=req.source.category??'';
  $('per').value=String(req.perTrack);$('cue').value=req.cue_ms==null?'':sec(req.cue_ms);$('shape').value=req.shape;
  $('advanced').open=!!(req.at_ms!=null||req.shape||req.cue_ms!=null||req.source.category||req.perTrack!==1);
  draw();search({keepLocation});
}
const shortcuts=templates.map(([title,req])=>[btn($('preset'),title,()=>apply(req)),JSON.stringify(libraryLinks.form(req))]);
for(const x of scenes)$('scene').add(new Option(`${x.number} · ${x.name}`,x.number));
$('scene').onchange=()=>apply(scenes[Number($('scene').value)-1].request);
function draw(){
  const p=phases[index];$('phases').replaceChildren();$('choices').replaceChildren();$('modes').replaceChildren();
  $('duration').textContent=phases.length>1?'共 '+sec(phases.reduce((n,x)=>n+x.ms,0))+' 秒':'片段时长';
  $('phases').hidden=$('drop').hidden=phases.length===1;
  phases.forEach((x,i)=>{
    const phase=btn($('phases'),'',()=>{index=i;draw();$('phases').children[i].focus()},'phase',index===i);
    el(phase,'small',`阶段 ${i+1}`);el(phase,'span',`${sec(x.ms)} 秒`);
  });
  $('sec').value=sec(p.ms);$('energy').value=p.energy??'';$('drop').disabled=phases.length===1;$('new').disabled=phases.length===6;
  for(const [k,name] of Object.entries(kinds)){
    btn($('modes'),name,()=>{mode=k;draw()},'',mode===k).title=guide[k];
    p[k].forEach(w=>btn($('choices'),(k==='prefer'?'':name+' ')+w+' ×',()=>{p[k]=p[k].filter(t=>t!==w);draw();search()},'selected '+k).title=name+' · '+w);
  }
  const terms=$('terms'),scroll=terms.scrollTop;terms.replaceChildren();
  const groups=new Map([['核心标签',[]]]);
  for(const [i,tag] of api.descriptors.entries()){
    if(tag.use==='energy'||(mode!=='prefer'&&api.preferenceOnly.has(i)))continue;
    const g=tag.use==='core'?'核心标签':tag.group??names[tag.prefix]??(tag.prefix||'标签');
    if(!groups.has(g))groups.set(g,[]);
    groups.get(g).push({w:short(tag.id),definition:tag.definition});
  }
  for(const [title,items] of groups){
    if(!items.length)continue;
    el(terms,'div',title,'group');const row=el(terms,'div','','row');
    for(const {w,definition} of items){const selected=p[mode].includes(w);const b=btn(row,w,()=>{
      for(const k of Object.keys(kinds))p[k]=p[k].filter(t=>t!==w);
      if(!selected)p[mode].push(w);draw();search();
    },'',selected);b.title=definition||title+' · '+w}
  }terms.scrollTop=scroll;
}
$('reset').onclick=()=>{previous=null;savedOnly=false;updateBookmarks();apply({phases:[defaults()]})};$('new').onclick=()=>{phases.push(defaults());index=phases.length-1;draw();search()};
$('ranking').onchange=()=>search();
$('drop').onclick=()=>{if(phases.length>1){phases.splice(index,1);index=Math.max(index-1,0);draw();search()}};
$('sec').onchange=()=>{if(!$('sec').value||!$('sec').checkValidity()){$('sec').reportValidity();return}phases[index].ms=Math.round(1000*Number($('sec').value));draw();search()};
$('energy').onchange=()=>{phases[index].energy=$('energy').value||null;search()};$('category').onchange=$('per').onchange=$('shape').onchange=$('cue').onchange=search;
$('finder').onsubmit=e=>{e.preventDefault();search()};
$('q').oninput=e=>{if(e.isComposing)return;if(!$('q').value)$('at').value='';search()};
$('at').onkeydown=e=>{if(e.key==='Enter')search()};$('at').onchange=search;
$('search').onclick=()=>{search();if($('cards').childElementCount){sheet(false);window.scrollTo(0,0)}};
function sceneLink(parent,text,scene,hit){
  const link=el(parent,'a',text,'note');link.href=libraryLinks.link(scene,hit);
  link.onclick=()=>{if(location.hash===link.hash)openLocation()};
}
let reading=0;
function clearRecord(){
  reading++;$('recordInfo').replaceChildren();$('loadError').hidden=true;$('loadError').textContent='';
}
$('restore').onclick=()=>$('record').click();
$('record').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value='';
  const id=++reading;
  try{
    const text=await file.text();if(id!==reading)return;
    const saved=libraryLinks.restore(JSON.parse(text.replace(/^\uFEFF/,'')));
    savedOnly=false;updateBookmarks();apply(saved.pinned);
    const box=$('recordInfo');
    el(box,'span',saved.request.at_ms==null?`已核对导出依据 · 当前按原查询排第 ${saved.rank} 条`:'已核对导出依据 · 指定区间');
    if(saved.request.at_ms==null&&!libraryLinks.identify(saved.request))btn(box,'返回原查询全部候选',()=>apply(saved.request));
  }catch(err){
    if(id===reading){$('loadError').hidden=false;$('loadError').textContent='载入失败：'+(err instanceof SyntaxError?'请检查 JSON 格式。':err.message)}
  }
};
function updateLocation(hash){
  if(location.hash===hash)return;
  // Never leave a bookmark pointing at a previous scene after the user edits its conditions.
  try{history.replaceState(history.state,'',location.href.split('#')[0]+hash)}
  catch(e){if(e.name!=='SecurityError')throw e} // Some embedded file viewers block history changes.
}
function search({keepLocation=false}={}){
  clearRecord();
  if(active)halt();
  const sparse=reserve.filter(({word})=>phases.some(p=>p.must.includes(word)||p.prefer.includes(word)||p.exclude.includes(word)));
  $('support').textContent=sparse.length?sparse.map(x=>`${x.word} ${x.count} 首`).join(' · ')+'，请复听确认。':'';
  const category=$('category').value;$('feedback').textContent='';$('cards').replaceChildren();shown=0;$('more').hidden=true;hits=[];
  $('matches').textContent='候选片段';$('scene').value='';$('sceneInfo').replaceChildren();currentScene=null;
  for(const [button] of shortcuts)button.setAttribute('aria-pressed','false');
  if($('cue').validity.badInput||!$('cue').validity.valid||!$('at').validity.valid)$('advanced').open=true;
  if(!$('sec').reportValidity()||!$('cue').reportValidity()||!$('at').reportValidity()){
    if(!keepLocation)updateLocation('');return;
  }
  const at=$('at').value===''?null:Math.round(Number($('at').value)*1000);
  const shape=$('shape').value,cue_ms=$('cue').value===''?null:Math.round(1000*Number($('cue').value));
  let result,scene;
  const perTrack=+$('per').value;
  request=structuredClone({phases,shape,cue_ms,source:category?{category}:{},query:$('q').value,perTrack,limit:Math.max(2000,doc.tracks.length*perTrack)});
  if($('ranking').value)request.ranking=$('ranking').value;
  showPrevious();
  if(at!==null)request.at_ms=at;
  try{result=api.explain(request);hits=result.hits;scene=libraryLinks.identify(request)}
  catch(e){if(!keepLocation)updateLocation('');el($('cards'),'div',e.message,'empty err');return}
  if(!keepLocation)updateLocation(libraryLinks.address(request,hits[0]));
  if(savedOnly){hits=hits.filter(h=>bookmarks.has(api.idOf(h)));shown=0}
  currentScene=scene;
  const signature=JSON.stringify(libraryLinks.form(request));
  for(const [button,key] of shortcuts){
    button.setAttribute('aria-pressed',String(key===signature));
    if(key===signature){
      const row=$('preset');
      row.scrollLeft+=button.getBoundingClientRect().left-row.getBoundingClientRect().left;
    }
  }
  if(scene){
    $('scene').value=String(scene.number);
    view.scene?.($('sceneInfo'),scene);
  }else if(at!==null){
    const original=libraryLinks.identify({...request,query:'',at_ms:null});
    if(original)sceneLink($('sceneInfo'),`查看「${original.name}」全部候选`,original);
  }
  el($('matches'),'small',`${hits.length} 段${request.perTrack>1?' · '+new Set(hits.map(api.idOf)).size+' 首':''}`);
  const pending=hits.filter(h=>h.uncertain).length;
  const messages=[];
  if(view.audio&&hits.some(h=>h.needsReview))messages.push('请复听确认筛选条件');
  if(!savedOnly&&result.ranking.top_tied>1&&result.ranking.top_tied<hits.length)messages.push(`${result.ranking.top_tied} 段并列第一`);
  const notice=view.notice?.(request,hits);if(notice)messages.push(notice);
  if(pending)messages.push(`${pending} 段待判`);
  $('feedback').textContent=messages.join(' · ');
  if(!hits.length){
    if(savedOnly){
      const empty=el($('cards'),'div',bookmarks.size?'收藏曲目中没有符合当前条件的片段。':'点击曲目旁的书签图标，就能在这里找到它。','empty');
      btn(empty,'查看全部匹配曲目',()=>$('saved').click(),'tonal');return;
    }
    const reason=!result.matching?'曲名、ID、专辑或分类没有匹配项。':result.tooShort===result.matching?(at===null?'符合资料条件的曲目都短于要求的总时长。':'从指定起点开始，原曲剩余时长不足。'):Object.keys(result.rejected).join('；')+'。';
    const empty=el($('cards'),'div',reason,'empty');
    btn(empty,'清除筛选',()=>apply({query:result.matching?$('q').value:'',phases:[defaults()]}),'tonal');
  }
  append();
}
function append(){const end=Math.min(shown+10,hits.length);while(shown<end){card(hits[shown]);shown++}$('more').hidden=shown>=hits.length}
$('more').onclick=append;
const levelText=x=>x===null?'—':x.toFixed(1);
function chart(parent,t,h){
  const c=el(parent,'canvas','','chart');c.width=960;c.height=96;c.setAttribute('role','img');
  c.setAttribute('aria-label',`${t.loudness?'全曲响度':'全曲时间轴'}，蓝色选段 ${range(h.start_ms,h.end_ms)}`);
  const g=c.getContext('2d'),x=ms=>c.width*ms/t.duration_ms;
  const start=x(h.start_ms),end=x(h.end_ms);
  if(!t.loudness){
    g.fillStyle='#e6edf7';g.beginPath();g.roundRect(0,35,c.width,26,13);g.fill();
    for(const [i,stage] of h.stages.entries()){
      g.fillStyle=i%2?'#5297ef':'#0b57d0';g.beginPath();
      g.roundRect(x(stage.start_ms),24,Math.max(2,x(stage.end_ms)-x(stage.start_ms)-3),48,9);g.fill();
    }
    return;
  }
  g.fillStyle='#dceaff';g.beginPath();g.roundRect(start,0,Math.max(4,end-start),96,10);g.fill();
  for(let i=3;t.loudness&&i<c.width;i+=8){
    const ms=i*t.duration_ms/c.width,v=t.loudness?.[Math.floor(ms/100)]??-600;
    const height=Math.max(5,Math.min(84,Math.pow(10,(v+120)/440)*86));
    g.fillStyle=i>=start&&i<end?'#0b57d0':'#afc2dc';g.beginPath();g.roundRect(i,48-height/2,5,height,2.5);g.fill();
  }
  g.fillStyle='#002e6f';for(const step of h.stages.slice(1))g.fillRect(x(step.start_ms),0,4,96);
  if(h.cue){g.fillStyle='#af3b5e';g.fillRect(x(h.cue.at_ms)-2,0,4,96)}
}
function showPrevious(){
  const box=$('previous');box.replaceChildren();box.hidden=!previous;
  if(!previous)return;
  const {track,start_ms:a,end_ms:b}=previous;
  el(box,'strong',`前段 · ${track.title} ${range(a,b)}`);
  btn(box,'清除前段',()=>{previous=null;search()},'flat');
}
function joinRow(panel,j){
  const row=el(panel,'div','','line note');
  const d=j.delta_lu;
  el(row,'span',d===null?'响度数据不足':`${levelText(j.from)} → ${levelText(j.to)} LUFS（${d>0?'+':''}${d.toFixed(1)} LU）`,Math.abs(d)>=6?'flag caution':'');
  el(row,'span',j.shared.length?'共同音色：'+j.shared.map(short).join('、'):'未确认共同音色');
  if(Math.abs(d)>=6)el(row,'span',`两侧各 ${sec(j.span_ms)} 秒差异较大，复听是否需要渐变。`,'note');
  return row;
}
function card(h){
  const id=api.idOf(h),t=byId.get(id),a=h.start_ms,b=h.end_ms,article=el($('cards'),'article');
  const head=el(article,'div','','track');
  if(!view.audio)el(head,'strong',String(shown+1),'rank').setAttribute('aria-label',`第 ${shown+1} 条`);
  else {
    const toggle=btn(head,'',()=>{
      if(active?.panel===panel){
        if(!audio.paused){audio.pause();return}
        if(!active.alt && active.a===a && active.b===b && !audio.error && audio.currentTime*1000<b-1){audio.play().catch(()=>notify('无法播放'));return}
      }
      play(panel,t,a,b);
    },'icon listen');
    toggle.dataset.title=t.title;toggle.dataset.id=id;icon(toggle,'play','试听 '+t.title);
  }
  const name=el(head,'div','','name');el(name,'h3',t.title).title=t.title;
  el(name,'small',[String(id),t.source?.category].filter(Boolean).join(' · '));
  const graph=el(head,'div','','graph');chart(graph,t,h);
  const timing=el(graph,'div','','line spread');el(timing,'span',range(a,b));el(timing,'span',`${sec(b-a)} 秒`);
  const bookmark=btn(head,'',()=>toggleBookmark(id,t.title),'icon bookmark');
  bookmark.dataset.id=id;markButton(bookmark,id,t.title);
  const copy=btn(head,'',async()=>{
    const text=`BGM ${id} ${t.title} · ${view.clock??'本地试听'} [${sec(a)}, ${sec(b)}) 秒${view.copyNote??''}`;
    try{await navigator.clipboard.writeText(text);notify('已复制 ID 与时间')}catch{window.prompt('复制本地试听位置',text)}
  },'icon');icon(copy,'copy','复制 ID 与时间');
  const expand=btn(head,'',()=>{panel.hidden=!panel.hidden;expand.setAttribute('aria-expanded',String(!panel.hidden))},'icon expand');
  icon(expand,'down','详情与更多操作');expand.setAttribute('aria-expanded','false');
  const summary=el(article,'div','','summary line');
  if(h.stages.length>1){
    for(const [i,s] of h.stages.entries()){
      if(!i&&h.joins)continue;
      const at=s.start_ms;
      const title=h.joins?'转折 '+sec(at-a)+' 秒':'阶段 '+(i+1);
      audition(summary,title,()=>i&&h.joins?play(panel,t,Math.max(a,at-3000),Math.min(b,at+3000)):play(panel,t,at,s.end_ms),'mini');
    }
  }else{
    const labels=[];
    for(const [key,c] of Object.entries(h.stages[0].values)){
      const word=key===api.energyField?'低中高'[+phases[0].energy]+'能量':short(key);
      const ms=key===api.energyField?c[phases[0].energy]:c['1']+c['2'];
      if(ms && ms<b-a && labels.length<4)labels.push(`${word} ${sec(ms)} 秒`);
    }
    if(labels.length)el(summary,'small',labels.join(' · '));
  }
  if(h.cue)audition(summary,'峰值 '+sec(h.cue.offset_ms)+' 秒',()=>play(panel,t,Math.max(a,h.cue.at_ms-2000),Math.min(b,h.cue.at_ms+2000)),'mini');
  if(h.uncertain)el(summary,'span','覆盖待判','flag caution');
  const panel=el(article,'div','','detail');panel.hidden=true;
  const meta=el(panel,'div','','line spread');if(t.source?.album)el(meta,'span',t.source.album,'note');
  const badge=view.badge?.(t);if(badge)el(meta,'span',badge,'flag');
  if(currentScene)sceneLink(meta,'定位本段',currentScene,h);
  const edge=h.edge??BgmSearch.edgeLevels(t,a,b);
  el(panel,'p',`全曲 ${time(t.duration_ms)}`+(t.loudness?` · 首尾 ${levelText(edge.entry)} → ${levelText(edge.exit)} LUFS`:''),'note');
  const clip={track:t,start_ms:a,end_ms:b};
  if(previous){
    const j=api.join(previous,clip),box=el(article,'div','','ev');
    el(box,'strong',`从《${previous.track.title}》接入 · 两侧各 ${sec(j.span_ms)} 秒`);
    joinRow(box,j);
    const p=previous,actions=el(box,'div','','line');
    if(view.audio){
      btn(actions,'▶ 听前段末尾',()=>play(panel,p.track,Math.max(p.start_ms,p.end_ms-4000),p.end_ms));
      btn(actions,'▶ 听本段开头',()=>play(panel,t,a,Math.min(b,a+4000)));
    }
    if(Math.abs(j.delta_lu)>=6)el(box,'small',`若需平顺衔接，可先试将${j.delta_lu>0?'后段开头':'前段末尾'}降低 ${Math.min(6,Math.round(Math.abs(j.delta_lu)/2))} dB，再复听。未自动改音量。`);
  }
  if(request.cue_ms!==null){
    const mark=el(panel,'div','','line note');
    el(mark,'span',h.cue?`片内 ${sec(h.cue.offset_ms)} 秒有响度峰，原曲 ${time(h.cue.at_ms)} · ${levelText(h.cue.lufs)} LUFS`:'目标附近未找到合适的局部响度峰');
    if(h.cue)audition(mark,'▶ 听峰值附近',()=>play(panel,t,Math.max(a,h.cue.at_ms-2000),Math.min(b,h.cue.at_ms+2000)),'phase');
  }
  for(const [i,stage] of h.stages.entries()){
    if(i&&h.joins){
      const at=stage.start_ms,j=h.joins[i-1],turn=h.turns.find(x=>x.at_ms===at);
      const box=el(panel,'div','','ev'),line=el(box,'div','','line');
      audition(line,`▶ 听第 ${sec(at-a)} 秒转折`,()=>play(panel,t,Math.max(a,at-3000),Math.min(b,at+3000)),'phase');
      if(turn){
        const changes=turn.changes.filter(x=>x.gain>0).map(x=>short(x.field)+(x.direction==='rise'?'↑':'↓'));
        el(line,'small',(changes.join('　')||'标签未显示目标方向的变化')+(turn.changes.some(x=>x.unknown_ms)?' · 含未判':'')+`（前后各 ${sec(turn.span_ms)} 秒）`);
      }
      joinRow(box,j);
    }
    const row=el(panel,'div','','line labels');
    if(h.stages.length>1)audition(row,`▶ 阶段 ${i+1} · ${sec(stage.end_ms-stage.start_ms)} 秒`,()=>play(panel,t,stage.start_ms,stage.end_ms),'phase');
    for(const [w,v] of Object.entries(stage.values)){
      const count=w===api.energyField?v[phases[i].energy]:v['1']+v['2'];
      const criterion=stage.checks[w],excluded=criterion?.mode==='exclude',pending=stage.pending.includes(w);
      const label=excluded?'排除待核':sec(count)+' 秒'+(pending?' · 覆盖待判':'');
      const name=w===api.energyField?'低中高'[+phases[i].energy]+'能量':short(w);
      const f=el(row,'span',name+' '+label+(v['?']?' · 未知 '+sec(v['?'])+' 秒':''),excluded||pending||v['?']?'flag caution':'flag');f.title=`0 档 ${sec(v['0'])} 秒 · 1 档 ${sec(v['1'])} 秒 · 2 档 ${sec(v['2'])} 秒 · 未知 ${sec(v['?'])} 秒`;
    }
    for(const tag of contextTags)if(Object.hasOwn(stage.values,tag.id)){
      const lead=Math.min(tag.context_ms,stage.start_ms),line=el(panel,'div','','line note');
      if(lead&&view.audio)btn(line,`▶ 连同前 ${sec(lead)} 秒试听`,()=>play(panel,t,stage.start_ms-lead,stage.end_ms));
      el(line,'span',`${short(tag.id)}：${tag.definition}${lead<tag.context_ms?' 此处距曲首不足 '+sec(tag.context_ms)+' 秒。':''}`);
    }
  }
  const parts=t.segments.filter(p=>BgmSearch.intersection(p,a,b)>0);
  const evidence=parts.slice(0,2).map(p=>p.evidence).filter(Boolean).join(' ');
  if(evidence)el(panel,'p',evidence);
  const actions=el(panel,'div','','line actions');
  view.actions?.(actions,panel,t,a,b);
  const playable=Math.min(t.playable_ms??t.duration_ms,view.previewEnd?.(t)??Infinity);
  if(view.audio){
    btn(actions,'前后各 2 秒',()=>play(panel,t,Math.max(0,a-2000),Math.min(playable,b+2000)));
    btn(actions,'原曲定位',()=>play(panel,t,0,playable,a));
  }
  btn(actions,'设为前段，比较接缝',()=>{previous=clip;search();$('previous').scrollIntoView({block:'nearest'})},'flat');
  btn(actions,'导出依据',()=>{
    const data=JSON.stringify({info:doc.info,request,candidate:api.describe(h)},null,2);
    const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));
    link.download=`BGM-${encodeURIComponent(id)}-${a}-${b}.json`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  },'flat');
  const candidate=api.describe(h),differences=candidate.paired_differences;
  if(differences.length){
    el(summary,'span','有分歧或未判','flag caution');
    const names=[...new Set(differences.map(d=>short(d.field)))];
    el(panel,'p',`独立抽查有分歧或未判：${names.join('、')}。展开依据可试听对应区间。`,'note');
  }
  const dispute=candidate.disputes[0];
  if(dispute)el(panel,'p',`本段与旧判断有分歧，建议核对 ${range(dispute.start_ms,dispute.end_ms)} 的${dispute.fields.map(short).join('、')}。`,'note');
  const paired=candidate.repeats.reduce((n,p)=>n+p.end_ms-p.start_ms,0);
  const coverage=paired?`独立抽查覆盖 ${sec(paired)} / ${sec(b-a)} 秒`:'此段无独立抽查记录';
  const details=el(panel,'details');el(details,'summary',`查看 ${parts.length} 段原始依据和档位 · ${coverage}`);
  details.ontoggle=()=>{if(!details.open||details.children.length>1)return;
    el(details,'p','段界是估计位置；传输分块点不代表自然转折。0 无，1 次要，2 主导，? 未知。','note');
    for(const d of differences){
      const line=el(details,'div','','line');
      const text=v=>d.field===api.energyField?({'0':'低','1':'中','2':'高'}[v]??'未知'):({'0':'无','1':'次要','2':'主导'}[v]??'未知');
      audition(line,'▶ '+range(d.start_ms,d.end_ms),()=>play(panel,t,Math.max(0,d.start_ms-1000),Math.min(playable,d.end_ms+1000)));
      el(line,'small',`阶段 ${d.phase+1} · ${short(d.field)}：首遍${text(d.primary)}，复听${text(d.repeat)}。试听含前后各 1 秒。`);
    }
    for(const [i,s] of h.stages.entries())for(const [w,x] of Object.entries(s.checks)){
      const prefix=`阶段 ${i+1} · ${short(w)}：`;
      const note=x.mode==='must'?`首遍听出 ${sec(x.primary_positive_ms)} 秒，需 ${sec(x.target_ms)} 秒。未知 ${sec(x.unknown_ms)} 秒，另有 ${sec(x.contrary_positive_ms)} 秒与其他阳性记录相冲突。`
        :`首遍明确无 ${sec(x.primary_absent_ms)} 秒，未知 ${sec(x.unknown_ms)} 秒。现有记录未见阳性，排除仍需复听。`;
      el(details,'p',prefix+note,'note');
    }
    for(const p of candidate.prior){
      const words=p.positive.filter(w=>h.stages.some(s=>s.checks[w] && BgmSearch.intersection(s,p.start_ms,p.end_ms)>0));
      if(!words.length)continue;
      const source=view.protocols?.[p.protocol]??p.protocol;
      el(details,'p',`${source} ${p.clip} · ${range(p.original_start_ms,p.original_end_ms)} 有记录听出${words.map(short).join('、')}。该记录只提供原区间的判断，未计入首遍。`,'note');
    }
    for(const [group,rows] of [['首遍',parts],['独立复听',(t.repeats??[]).filter(p=>BgmSearch.intersection(p,a,b)>0)]])for(const p of rows){
      const x=el(details,'div','','ev'),top=el(x,'div','','line');
      audition(top,'▶ '+range(p.start_ms,p.end_ms),()=>play(panel,t,p.start_ms,Math.min(playable,p.end_ms)));
      el(top,'small',[group,({block:'分块起始',track:'曲首',listener:'块内转折'})[p.boundary]].filter(Boolean).join(' · '));
      view.segment?.(top,p);
      if(p.evidence)el(x,'p',p.evidence);el(x,'small',doc.fields.map((key,i)=>short(key)+' '+(key===api.energyField?(['低','中','高'][p.values[i]]??'?'):p.values[i])).join('　'));
      if(p.task)el(x,'small','任务 '+p.task+' · 段 '+(p.segment+1));
    }
  };
}
let cached=null,loadRequest=null,frame=0;
function syncButton(){
  if(!active)return;
  const article=active.panel.closest('article'),button=article.querySelector('.listen');
  article.classList.toggle('playing',!audio.paused);
  const playing=!audio.paused;
  icon(button,playing?'pause':'play',playing?'暂停 '+active.title:'试听 '+button.dataset.title);
}
function halt(){
  serial++;cancelAnimationFrame(frame);audio.pause();syncButton();loadRequest?.abort();loadRequest=null;
  if(active?.remote){audio.removeAttribute('src');audio.load()}
  active=null;$('dock').hidden=true;
}
$('stop').onclick=halt;
async function play(panel,t,a,b,at=a,alternate=null){
  const src=alternate??view.audio(t),remote=/^https?:\/\//i.test(src);
  halt();const id=serial;active={panel,a,b,remote,title:t.title,alt:!!alternate||String(api.idOf(t))!==panel.closest('article').querySelector('.listen').dataset.id};$('dock').hidden=false;
  $('now').textContent=[api.idOf(t),t.title,view.label?.(t,alternate)].filter(Boolean).join(' · ');$('clock').textContent=range(a,b);
  try{
    // The desktop preview serves whole files but cannot reliably serve MP3 byte ranges.
    if(!remote&&location.protocol==='oc-preview:'){
      if(cached?.src!==src){
        loadRequest=new AbortController();
        const response=await fetch(src,{signal:loadRequest.signal});
        if(!response.ok)throw new Error('读取音源失败：'+response.status);
        const blob=await response.blob();if(serial!==id)return;
        loadRequest=null;if(cached)URL.revokeObjectURL(cached.url);
        cached={src,url:URL.createObjectURL(blob)};
      }
      audio.src=cached.url;
    }else audio.src=src;
    audio.currentTime=at/1000;await audio.play();
  }catch(e){if(serial===id)$('clock').textContent=remote?'云端试听失败，请检查网络后重试。':'播放失败，请检查本地音源。'+e.message}
}
audio.onerror=()=>{if(active?.remote&&audio.error){syncButton();$('clock').textContent='云端试听失败，请检查网络后重试。'}};
function tick(){if(!active||audio.paused)return;const p=Math.round(audio.currentTime*1000);$('clock').textContent=time(p)+'　/　'+range(active.a,active.b);
  if(p>=active.b){audio.pause();audio.currentTime=active.b/1000;return}frame=requestAnimationFrame(tick)}
audio.onpause=syncButton;
audio.onplay=()=>{if(!active)return;syncButton();const m=audio.currentTime*1000;if(m>=active.b||m<active.a-5)audio.currentTime=active.a/1000;cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)};
audio.onseeked=()=>{
  if(!active||audio.readyState<1)return;
  const p=Math.round(audio.currentTime*1000);
  if(p<active.a-5&&active.a<audio.duration*1000)audio.currentTime=active.a/1000;
  if(p>active.b+5){audio.pause();audio.currentTime=active.b/1000}
};
audio.ontimeupdate=()=>{if(active&&audio.currentTime*1000>=active.b)audio.pause()};
function openLocation(){
  savedOnly=false;updateBookmarks();
  try{apply(libraryLinks.open(location.hash),true)}
  catch(e){
    halt();clearRecord();phases=[defaults()];index=0;mode='prefer';hits=[];shown=0;request=null;currentScene=null;
    for(const field of ['q','at','cue','category','shape','ranking','scene','sceneInfo','support']){
      if($(field).matches('input,select'))$(field).value='';else $(field).textContent='';
    }
    $('per').value='1';draw();$('cards').replaceChildren();$('more').hidden=true;$('matches').textContent='定位失败';
    $('feedback').textContent=e.message;
  }
}
window.addEventListener('hashchange',openLocation);openLocation();
