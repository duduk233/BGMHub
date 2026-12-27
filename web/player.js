const api=BgmSearch.prepare(doc),byId=new Map(doc.tracks.map(t=>[api.idOf(t),t]));
const examples=__SCENES__;
const view=libraryView(doc,examples,'__AUDIO_DIR__');
const timelineEnabled=(view.publicView||view.localLibrary)&&typeof setupTimeline==='function';
const libraryLinks=sceneLinks(doc,api,examples),scenes=libraryLinks.scenes;
const $=id=>document.getElementById(id);
// Keep legacy track IDs alongside exact clip positions; neither affects ranking.
const bookmarkKey='bgmhub:tracks:'+JSON.stringify([doc.info.format,doc.info.catalog,view.bookmarkName??view.name]);
const bookmarks=new Map();
try{
  const saved=JSON.parse(localStorage.getItem(bookmarkKey)??'[]');
  if(Array.isArray(saved))for(const entry of saved){
    const [id,a,b]=Array.isArray(entry)?entry:[entry];
    if(!byId.has(id))continue;
    if(Array.isArray(entry)&&(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<=a||b>byId.get(id).duration_ms))continue;
    bookmarks.set(JSON.stringify(entry),entry);
  }
}catch{} // A sandboxed file viewer can deny access to browser storage.
function updateBookmarks(){
  $('savedCount').textContent=bookmarks.size||'';
  $('saved').setAttribute('aria-label',`收藏夹，${bookmarks.size} 项`);
}
function markButton(b,key,title){
  const saved=bookmarks.has(key);
  icon(b,'mark',(saved?'取消收藏 ':'收藏 ')+title);
  b.setAttribute('aria-pressed',String(saved));
}
function toggleBookmark(key,title){
  if(bookmarks.has(key))bookmarks.delete(key);else bookmarks.set(key,JSON.parse(key));
  try{localStorage.setItem(bookmarkKey,JSON.stringify([...bookmarks.values()]))}
  catch{notify('浏览器限制了存储，本次收藏仅在当前页面有效')}
  updateBookmarks();
  for(const b of document.querySelectorAll('.bookmark'))if(b.dataset.key===key)markButton(b,key,title);
}
function showBookmarks(){
  const box=$('bookmarks');box.replaceChildren();
  if(!bookmarks.size)el(box,'p','点选段旁的书签，保存这段原曲时间。');
  for(const [key,entry] of [...bookmarks].reverse()){
    const [id,a,b]=Array.isArray(entry)?entry:[entry],t=byId.get(id);
    const row=el(box,'div','','line spread');
    const go=btn(row,'',()=>{
      $('favorites').close();sheet(false);
      apply(a==null?{query:String(id),phases:[{ms:Math.min(t.duration_ms,25000)}]}:
        libraryLinks.open(`#clip=${encodeURIComponent(id)},${a},${b}`));window.scrollTo(0,0);
    },'flat');
    el(go,'strong',t.title);el(go,'small',`${id}　${a==null?'整首收藏':range(a,b)}`);
    const remove=btn(row,'',()=>{toggleBookmark(key,t.title);showBookmarks()},'icon');
    icon(remove,'close','移除 '+t.title);
  }
  if(!$('favorites').open)$('favorites').showModal();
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
let mixing=false,localMix=null;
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
document.title=`BGMHub　${view.name}`;
if(view.intro){$('intro').hidden=false;$('intro').textContent=view.intro}
if(!view.audio){$('shape').parentElement.parentElement.hidden=true;$('shortcuts').hidden=true}
if(view.collection){$('collection').hidden=false;$('collection').textContent=view.collection}
if(view.publicView){
  $('restore').remove();
  $('record').remove();
  $('saveHelp').textContent='书签保留在当前浏览器。'+(!timelineEnabled?'在详情里复制片段链接，可分享原曲中的选段。':
    '拼接后可分段调音，点「下载拼接 WAV」保存整段演出。');
}
$('stats').textContent=`${doc.tracks.length} 首`+(doc.info.segments?`　${doc.info.segments.toLocaleString('en-US')} 段`:'');$('stats').title=view.name;
updateBookmarks();
$('saved').onclick=showBookmarks;
$('version').textContent=`${view.name}　${doc.tracks.length} 首　${doc.info.segments} 段${view.note?'　'+view.note:''}`;
$('scene').parentElement.hidden=!scenes.length;
$('energy').parentElement.hidden=!api.energyField;
$('modes').hidden=$('terms').hidden=!doc.fields.length;
$('info').onclick=()=>$('about').showModal();
function sheet(open){$('filters').setAttribute('aria-expanded',String(open))}
$('filters').onclick=()=>sheet($('filters').getAttribute('aria-expanded')!=='true');
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.isComposing||$('about').open||$('favorites').open)return;
  if(e.key==='/'&&!e.target.matches('input,select,textarea,[contenteditable]')){e.preventDefault();$('q').focus();$('q').select()}
  if(e.code==='Space'&&active&&!e.target.closest('button,summary,a,select,textarea,input:not(#seek),[contenteditable]')){
    e.preventDefault();if(!e.repeat)togglePlayback();
  }
  if(e.key==='Escape'&&!e.target.matches('select,input[type=search]')){
    if($('filters').getAttribute('aria-expanded')==='true'){sheet(false);$('filters').focus()}
    else if(active)halt();
  }
});
if(api.sourceFields.includes('category'))for(const cat of [...new Set(doc.tracks.map(t=>t.source?.category).filter(Boolean))].sort())el($('category'),'option',cat).value=cat;
$('category').parentElement.hidden=$('category').options.length===1;
const trackVersion=$('trackVersion');
if(api.sourceFields.includes('version')){
  const versions=new Map();
  for(const {source} of doc.tracks){
    if(source?.version)versions.set(source.version,[source.version,source.alias].filter(Boolean).join('　'));
  }
  for(const [value,label] of [...versions].sort(([a],[b])=>String(a).localeCompare(String(b),'zh',{numeric:true}))){
    trackVersion.add(new Option(label,value));
  }
  trackVersion.parentElement.hidden=!versions.size;
  trackVersion.onchange=()=>{
    if(mixing){
      setTimelineConstraints(null);
      if($('at').value!=='')$('at').value=$('q').value='';
      return search();
    }
    if($('at').value!==''){
      const pinned=byId.get($('q').value);
      if(pinned&&+$('at').value===0&&phases.length===1&&phases[0].ms===pinned.duration_ms){
        return apply({phases:[defaults()],source:trackVersion.value?{version:trackVersion.value}:{}});
      }
      $('at').value='';$('q').value='';
    }
    search();
  };
}
function apply(input,keepLocation=false,cross=false,constraints=null){
  const req=libraryLinks.form(input);phases=req.phases;index=0;mode='prefer';
  mixing=cross;
  if(timelineEnabled)setTimelineConstraints(constraints,true);
  $('ranking').value=req.ranking??'';
  $('q').value=req.query;$('at').value=req.at_ms==null?'':sec(req.at_ms);$('category').value=req.source.category??'';
  trackVersion.value=req.source.version??(req.at_ms!=null?byId.get(req.query)?.source?.version:'')??'';
  $('per').value=String(req.perTrack);$('cue').value=req.cue_ms==null?'':sec(req.cue_ms);$('shape').value=req.shape;
  $('advanced').open=req.at_ms!=null;
  draw();search({keepLocation});
}
function applyPreset(req){
  const version=trackVersion.value;
  if(version&&!req.source?.version&&req.at_ms==null)req={...req,source:{...req.source,version}};
  apply(req,false,mixing);
}
const shortcuts=templates.map(([title,req])=>[btn($('preset'),title,()=>applyPreset(req)),JSON.stringify(libraryLinks.form(req))]);
function revealPreset(){
  const row=$('preset'),button=row.querySelector('[aria-pressed=true]');
  if(!button||row.scrollWidth<=row.clientWidth)return;
  const clip=row.getBoundingClientRect(),rect=button.getBoundingClientRect();
  if(rect.left<clip.left||rect.right>clip.right)row.scrollLeft+=rect.left-clip.left-3;
}
if(typeof ResizeObserver!=='undefined')new ResizeObserver(revealPreset).observe($('preset'));
for(const x of scenes)$('scene').add(new Option(`${x.number}　${x.name}`,x.number));
$('scene').onchange=()=>applyPreset(scenes[Number($('scene').value)-1].request);
function draw(){
  const p=phases[index];$('phases').replaceChildren();$('choices').replaceChildren();$('modes').replaceChildren();
  $('duration').textContent=phases.length>1?'共 '+sec(phases.reduce((n,x)=>n+x.ms,0))+' 秒':'片段时长';
  $('phases').hidden=$('drop').hidden=phases.length===1;
  phases.forEach((x,i)=>{
    const phase=btn($('phases'),'',()=>{index=i;draw();$('phases').children[i].focus()},'phase',index===i);
    const word=x.must[0]??x.prefer[0];
    el(phase,'small',word??`阶段 ${i+1}`);el(phase,'span',`${sec(x.ms)} 秒`);
    phase.setAttribute('aria-label',`阶段 ${i+1} ${word??''} ${sec(x.ms)} 秒`);
  });
  $('sec').value=sec(p.ms);$('energy').value=p.energy??'';$('drop').disabled=phases.length===1;$('new').disabled=phases.length===6;
  for(const [k,name] of Object.entries(kinds)){
    btn($('modes'),name,()=>{mode=k;draw();$('modes').querySelector('[aria-pressed=true]').focus()},'',mode===k).title=guide[k];
    p[k].forEach(w=>btn($('choices'),(k==='prefer'?'':name+' ')+w+' ×',()=>{p[k]=p[k].filter(t=>t!==w);draw();search()},'selected '+k).title=name+'　'+w);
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
      [...terms.querySelectorAll('button')].find(x=>x.textContent===w)?.focus({preventScroll:true});
    },'',selected);b.title=view.publicView?title+'　'+w:definition||title+'　'+w}
  }terms.scrollTop=scroll;
}
$('reset').onclick=()=>{
  previous=null;
  $('fade').value='800';apply({phases:[defaults()]},false,mixing);
};
$('new').onclick=()=>{phases.push(defaults());index=phases.length-1;draw();search()};
$('ranking').onchange=()=>search();
$('drop').onclick=()=>{if(phases.length>1){phases.splice(index,1);index=Math.max(index-1,0);draw();search()}};
$('sec').onchange=()=>{
  if(!$('sec').value||!$('sec').checkValidity()){$('sec').reportValidity();return}
  phases[index].ms=Math.round(1000*Number($('sec').value));
  // Blur fires before click. Preserve the pending pointer target when changing tabs.
  const tab=$('phases').children[index],duration=`${sec(phases[index].ms)} 秒`;
  tab.lastElementChild.textContent=duration;
  tab.setAttribute('aria-label',`阶段 ${index+1} ${phases[index].must[0]??phases[index].prefer[0]??''} ${duration}`);
  if(phases.length>1)$('duration').textContent='共 '+sec(phases.reduce((n,x)=>n+x.ms,0))+' 秒';
  search();
};
$('energy').onchange=()=>{phases[index].energy=$('energy').value||null;search()};$('category').onchange=$('per').onchange=$('shape').onchange=$('cue').onchange=search;
$('finder').onsubmit=e=>{e.preventDefault();search();sheet(false);window.scrollTo(0,0)};
$('q').oninput=e=>{if(e.isComposing)return;if($('q').value!==request?.query)$('at').value='';search()};
$('at').onkeydown=e=>{if(e.key==='Enter')search()};$('at').onchange=search;
$('search').onclick=()=>{
  if(!$('sec').reportValidity())return;
  if(!mixing||!localMix)search();
  if($('cards').childElementCount){sheet(false);window.scrollTo(0,0)}
};
function sceneLink(parent,text,scene,hit){
  const link=el(parent,'a',text,'note');link.href=libraryLinks.link(scene,hit);
  link.onclick=()=>{if(location.hash===link.hash)openLocation()};
}
let reading=0;
function clearRecord(){
  reading++;$('recordInfo').replaceChildren();$('loadError').hidden=true;$('loadError').textContent='';
}
if(!view.publicView)$('restore').onclick=()=>{$('about').close();$('record').click()};
if(!view.publicView)$('record').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value='';
  const id=++reading;
  try{
    const text=await file.text();if(id!==reading)return;
    const saved=libraryLinks.restore(JSON.parse(text.replace(/^\uFEFF/,'')));
    apply(saved.pinned);
    const box=$('recordInfo');
    el(box,'span',saved.request.at_ms==null?`已核对导出依据　当前按原查询排第 ${saved.rank} 条`:'已核对导出依据　指定区间');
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
  localMix?.dispose();localMix=null;
  const sparse=reserve.filter(({word})=>phases.some(p=>p.must.includes(word)||p.prefer.includes(word)||p.exclude.includes(word)));
  $('support').textContent=sparse.length?sparse.map(x=>`${x.word} ${x.count} 首`).join('　')+'，请复听确认。':'';
  const category=$('category').value;$('feedback').textContent='';$('cards').replaceChildren();shown=0;$('more').hidden=true;hits=[];
  $('matches').textContent='候选片段';$('scene').value='';$('sceneInfo').replaceChildren();currentScene=null;
  for(const [button] of shortcuts)button.setAttribute('aria-pressed','false');
  if(timelineEnabled){
    updateArrangement();
    if(mixing){searchTimeline();return}
  }
  if($('cue').validity.badInput||!$('cue').validity.valid||!$('at').validity.valid)$('advanced').open=true;
  if(!$('sec').reportValidity()||!$('cue').reportValidity()||!$('at').reportValidity()){
    if(!keepLocation)updateLocation('');return;
  }
  const at=$('at').value===''?null:Math.round(Number($('at').value)*1000);
  const shape=$('shape').value,cue_ms=$('cue').value===''?null:Math.round(1000*Number($('cue').value));
  let result,scene;
  const perTrack=+$('per').value;
  $('advanced').querySelector('summary').textContent='更多筛选'+(shape||cue_ms!=null||category||perTrack!==1||at!==null?'　已设置':'');
  request=structuredClone({phases,shape,cue_ms,source:category?{category}:{},query:$('q').value,perTrack,limit:Math.max(2000,doc.tracks.length*perTrack)});
  if(trackVersion.value)request.source.version=trackVersion.value;
  if($('ranking').value)request.ranking=$('ranking').value;
  showPrevious();
  if(at!==null)request.at_ms=at;
  try{result=api.explain(request);hits=result.hits;scene=libraryLinks.identify(request)}
  catch(e){if(!keepLocation)updateLocation('');el($('cards'),'div',e.message,'empty err');return}
  if(!keepLocation)updateLocation(libraryLinks.address(request,hits[0]));
  currentScene=scene;
  // Show the matching preset while keeping the exact version filter in exported records.
  const presetForm=libraryLinks.form(request);
  if(!scene&&presetForm.source.version){
    delete presetForm.source.version;
    scene=libraryLinks.identify(presetForm);
  }
  const signature=JSON.stringify(presetForm);
  for(const [button,key] of shortcuts){
    button.setAttribute('aria-pressed',String(key===signature));
  }
  revealPreset();
  if(scene){
    $('scene').value=String(scene.number);
    view.scene?.($('sceneInfo'),scene);
  }else if(at!==null){
    const original=libraryLinks.identify({...request,query:'',at_ms:null});
    if(original)sceneLink($('sceneInfo'),`查看「${original.name}」全部候选`,original);
  }
  el($('matches'),'small',`${hits.length} 段${request.perTrack>1?'　'+new Set(hits.map(api.idOf)).size+' 首':''}`);
  const pending=hits.filter(h=>h.uncertain).length;
  const messages=[];
  if(view.audio&&hits.some(h=>h.needsReview))messages.push('请复听确认筛选条件');
  if(result.ranking.top_tied>1&&result.ranking.top_tied<hits.length)messages.push(`${result.ranking.top_tied} 段并列第一`);
  const notice=view.notice?.(request,hits);if(notice)messages.push(notice);
  if(pending)messages.push(`${pending} 段待判`);
  $('feedback').textContent=messages.join('　');
  if(!hits.length){
    const reason=!result.matching?'曲名、ID、专辑或分类没有匹配项。':result.tooShort===result.matching?(at===null?'符合资料条件的曲目都短于要求的总时长。':'从指定起点开始，原曲剩余时长不足。'):Object.keys(result.rejected).join('；')+'。';
    const empty=el($('cards'),'div',reason,'empty');
    if(at!==null)btn(empty,'取消指定起点',()=>{$('at').value='';search()},'tonal');
    if($('q').value)btn(empty,'清除搜索词',()=>{$('q').value=$('at').value='';search()},'flat');
    btn(empty,'重置全部筛选',()=>$('reset').click(),'tonal');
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
function segmentBrowser(article,graph,summary,panel,t,a,b,bodyEnd){
  const parts=t.segments;
  if(!parts.length)return;
  const {selected,label}=segmentSelection(parts,a,b);
  const caption=`全曲 ${parts.length} 段`+(label?`　选中第 ${label} 段`:'　选区未标注');
  const moods=selected.filter(n=>parts[n-1].start_ms<bodyEnd&&!parts[n-1].alignment_only)
    .map(n=>doc.fields.find((key,i)=>key.startsWith('emotion.')&&parts[n-1].values[i]==='2'));
  const changes=moods.filter((m,i)=>m!==moods[i-1]);
  if(moods.length&&moods.every(Boolean)){
    const flow=el(article.querySelector('.name'),'small',changes.map(short).join(' → '),'mood-flow');
    flow.title='选段各段的主导情绪示例：'+flow.textContent;
  }
  // Describe an actual annotated interval, even when the clip starts halfway through it.
  if(t.arc&&!timelineEnabled){
    const lead=parts.filter(p=>p.feeling&&p.start_ms<b&&p.end_ms>a)
      .sort((l,r)=>BgmSearch.intersection(r,a,b)-BgmSearch.intersection(l,a,b))[0];
    if(lead){
      const box=el(article,'div','','listening-note');
      summary.before(box);
      el(box,'small','AI 听感　'+range(lead.start_ms,lead.end_ms));
      el(box,'strong',lead.feeling);
      el(box,'p',lead.evidence);
    }
  }
  const drawer=el(article,'section','','chapters');drawer.hidden=true;
  drawer.id='chapters-'+shown;drawer.setAttribute('aria-label',t.title+' 全曲分段');
  const toggle=btn(summary,'',()=>show(drawer.hidden),'chapters-toggle');
  toggle.innerHTML='<svg aria-hidden="true"><use href="#segments-icon"/></svg><span></span><svg aria-hidden="true"><use href="#down"/></svg>';
  toggle.querySelector('span').textContent=caption;
  summary.prepend(toggle);toggle.setAttribute('aria-controls',drawer.id);toggle.setAttribute('aria-expanded','false');
  toggle.setAttribute('aria-label','全曲分段：'+caption);
  const strip=btn(graph,'',e=>{
    const box=strip.getBoundingClientRect(),at=(e.clientX-box.left)*t.duration_ms/box.width;
    const i=e.detail?parts.findIndex(p=>p.start_ms<=at&&at<p.end_ms):-1;
    show(true,i);
  },'chapter-strip');
  strip.setAttribute('aria-label',caption+'，展开分段');strip.setAttribute('aria-controls',drawer.id);
  strip.title='按原曲时间查看分段';
  for(const [i,p] of parts.entries()){
    const bar=el(strip,'span','',selected.includes(i+1)?'inside':'');
    bar.style.left=100*p.start_ms/t.duration_ms+'%';bar.style.width=100*(p.end_ms-p.start_ms)/t.duration_ms+'%';
    bar.title=`第 ${i+1} 段　${range(p.start_ms,p.end_ms)}`;
  }
  graph.querySelector('.wave').after(strip);
  function show(open,index=-1){
    drawer.hidden=!open;toggle.setAttribute('aria-expanded',String(open));strip.setAttribute('aria-expanded',String(open));
    if(!open)return;
    if(!drawer.childElementCount)populate();
    const list=drawer.lastElementChild;
    const row=list.children[index<0?(selected[0]??1)-1:index];
    for(const child of list.children)child.classList.toggle('pointed',child===row&&index>=0);
    list.scrollTop=row.offsetTop;
    if(drawer.getBoundingClientRect().top>innerHeight-140)toggle.scrollIntoView({block:'start'});
  }
  function populate(){
    const top=el(drawer,'div','','line spread');
    el(top,'strong',`${view.evidenceLabel??'分段标注'}　${parts.length} 段`);
    el(top,'small',`选段 ${range(a,b)}`);
    if(t.arc)el(drawer,'p','全曲走向　'+t.arc,'note');
    const list=el(drawer,'div','','chapter-list');
    for(const [i,p] of parts.entries()){
      const row=el(list,'div','',selected.includes(i+1)?'chapter inside':'chapter');
      const stamp=el(row,'div','','chapter-time');el(stamp,'strong',String(i+1).padStart(2,'0'));
      const end=Math.min(p.end_ms,view.previewEnd?.(t)??Infinity,t.playable_ms??Infinity);
      const times=range(p.start_ms,p.end_ms);
      if(view.audio&&end>p.start_ms)btn(stamp,'▶ '+times,()=>play(panel,t,p.start_ms,end),'flat');
      else el(stamp,'span',times);
      const text=el(row,p.evidence?'details':'div','','chapter-text');
      if(p.evidence&&p.feeling&&selected.includes(i+1))text.open=true;
      const tags=['2','1'].flatMap(v=>doc.fields.filter((key,j)=>key!==api.energyField&&p.values[j]===v));
      const title=el(text,p.evidence?'summary':'strong',tags.slice(0,3).map(short).join('　')||(view.evidenceLabel??'分段标注'));
      if(selected.includes(i+1)&&(a>p.start_ms||b<p.end_ms)){
        el(title,'small','选用 '+range(Math.max(a,p.start_ms),Math.min(b,p.end_ms)),'cut');
      }
      if(p.feeling)el(text,'strong',p.feeling);
      if(p.evidence)el(text,'p',p.evidence);
      else if(!tags.length)el(text,'small','无听感描述');
      if(p.scene_note)el(text,'p',p.scene+'　'+p.scene_note);
      if(p.entry&&p.exit)el(text,'p','段首　'+p.entry+'　→　段尾　'+p.exit);
      if(p.risk)el(text,'small',p.risk,'caution');
    }
  }
}
function showPrevious(){
  const box=$('previous');box.replaceChildren();box.hidden=!previous;
  if(!previous)return;
  const {track,start_ms:a,end_ms:b}=previous;
  el(box,'strong',`前段　${track.title} ${range(a,b)}`);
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
function explainChoice(article,track,hit,part,criteria){
  const reasons=part?.reasons??recommendationReasons(track,hit.stages,api.energyField);
  const box=el(article,'div','','reasons');
  for(const [i,r] of reasons.entries()){
    const row=el(box,part?'details':'div','','reason');
    const lead=el(row,part?'summary':'div','','line');
    const heading=reasons.length>1?`阶段 ${i+1}`:part?'推荐依据':'选段依据';
    el(lead,'strong',heading);
    const matched=r.matched.slice(0,3).map(m=>`${m.word} ${sec(m.ms)} 秒`);
    const energy=criteria[i].energy;
    if(energy!=null){
      const ms=hit.stages[i].values[api.energyField][energy];
      matched.push(`${'低中高'[+energy]}能量 ${sec(ms)} 秒`);
    }
    if(matched.length)el(lead,'span',matched.join('　'));
    if(r.scene)el(part?row:lead,'small','画面建议　'+r.scene);
    if(part&&(r.risks.length||r.review.length))el(lead,'small','有复听提示','review');
    if(r.note){
      const p=el(row,'p');
      el(p,'span',r.scope==='clip'?'选区 AI 听感　':`第 ${r.segment} 段 AI 听感　`);
      if(r.feeling)el(p,'b',r.feeling.replace(/[。！？]?$/,m=>m||'。'));
      p.append(r.note);
    }else el(row,'p','缺少这段的听感记录，请试听确认。');
    if(r.scene_note)el(row,'p','画面建议　'+r.scene_note);
    const warnings=[...r.risks,...r.review];
    if(warnings.length)el(row,'small','复听提示　'+warnings.join('，'),'review');
  }
}
function card(h,part=null){
  const id=api.idOf(h),t=byId.get(id),a=h.start_ms,b=h.end_ms,article=el($('cards'),'article');
  const criteria=part?[part.phase]:phases;
  if(part){
    const line=el(article,'div','','line part');
    el(line,'strong',`${shown+1}　${range(part.timeline_start_ms,part.timeline_end_ms)}`);
    el(line,'span',[...(part.phase.must??[]),...(part.phase.prefer??[])].join('　')||`阶段 ${shown+1}`);
    if(part.timeline_end_ms-part.timeline_start_ms<b-a)el(line,'small',`含 ${sec(b-a-part.phase.ms)} 秒尾音`);
  }
  const head=el(article,'div','','track');
  if(!view.audio)el(head,'strong',String(shown+1),'rank').setAttribute('aria-label',`第 ${shown+1} 条`);
  else {
    const toggle=btn(head,'',()=>{
      if(active?.panel===panel&&!active.alt&&active.a===a&&active.b===b){togglePlayback();return}
      play(panel,t,a,b);
    },'icon listen');
    Object.assign(toggle.dataset,{title:t.title,id,start:a,end:b});icon(toggle,'play','试听 '+t.title);
  }
  const label=view.trackLabel?.(t);
  const name=el(head,'div','',label?'name bilingual':'name');el(name,'h3',label?.title??t.title).title=t.title;
  const category=t.source?.category;
  el(name,'small',label?.subtitle??[String(id),view.publicView&&category==='其他需求'?'':category].filter(Boolean).join('　'));
  const graph=el(head,'div','','graph'),wave=el(graph,'div','','wave');chart(wave,t,h);
  const cursor=el(wave,'span','','playhead');cursor.hidden=true;
  const timing=el(graph,'div','','line spread');el(timing,'span',range(a,b));el(timing,'span',`${sec(b-a)} 秒`);
  const key=JSON.stringify([id,a,b]);
  const bookmark=btn(head,'',()=>toggleBookmark(key,t.title),'icon bookmark');
  bookmark.dataset.key=key;markButton(bookmark,key,t.title);
  const copy=btn(head,'',async()=>{
    const text=`BGM ${id} ${t.title}　${view.clock??'本地试听'} [${sec(a)}, ${sec(b)}) 秒${view.copyNote??''}`;
    try{await navigator.clipboard.writeText(text);notify('已复制 ID 与时间')}catch{window.prompt('复制本地试听位置',text)}
  },'icon');icon(copy,'copy','复制 ID 与时间');
  const expand=btn(head,'',()=>{panel.hidden=!panel.hidden;expand.setAttribute('aria-expanded',String(!panel.hidden))},'icon expand');
  icon(expand,'down','详情与更多操作');expand.setAttribute('aria-expanded','false');
  const summary=el(article,'div','','summary line');
  if(h.stages.length>1){
    const controls=el(summary,'div','','line moments');
    if(h.joins)el(controls,'small','转折');
    for(const [i,s] of h.stages.entries()){
      if(!i&&h.joins)continue;
      const at=s.start_ms;
      const title=h.joins?sec(at-a)+' 秒':(phases[i].must[0]??phases[i].prefer[0]??'阶段 '+(i+1))+' '+sec(s.end_ms-at)+' 秒';
      audition(controls,title,()=>i&&h.joins?play(panel,t,Math.max(a,at-3000),Math.min(b,at+3000)):play(panel,t,at,s.end_ms),'mini');
    }
    if(view.publicView){
      const labels=h.stages.flatMap((stage,i)=>Object.entries(stage.values).filter(([key])=>
        key!==api.energyField&&!stage.checks[key]&&phases[i].prefer.includes(short(key))).map(([,v])=>v['1']+v['2']));
      if(labels.length&&labels.some(n=>!n)){
        const count=labels.filter(Boolean).length;
        const hint=el(summary,'small',`偏好 ${count}/${labels.length}`);
        hint.title='各阶段有标注支持的偏好项数，展开详情查看时长';
      }
    }
  }else if(!timelineEnabled){
    const labels=[];
    for(const [key,c] of Object.entries(h.stages[0].values)){
      const word=key===api.energyField?'低中高'[+criteria[0].energy]+'能量':short(key);
      const ms=key===api.energyField?c[criteria[0].energy]:c['1']+c['2'];
      if(ms && ms<b-a && labels.length<4)labels.push(`${word} ${sec(ms)} 秒`);
    }
    if(labels.length)el(summary,'small',labels.join('　'));
  }
  if(h.cue)audition(summary,'峰值 '+sec(h.cue.offset_ms)+' 秒',()=>play(panel,t,Math.max(a,h.cue.at_ms-2000),Math.min(b,h.cue.at_ms+2000)),'mini');
  if(h.uncertain)el(summary,'span','覆盖待判','flag caution');
  if(timelineEnabled&&(!view.fullTrack||part))explainChoice(article,t,h,part,criteria);
  const panel=el(article,'div','','detail');panel.hidden=true;
  segmentBrowser(article,graph,summary,panel,t,a,b,h.stages.at(-1).end_ms);
  if(view.fullTrack){
    const end=t.playable_ms??t.duration_ms;
    const full=btn(summary,'听整首 '+time(Math.round(end/1000)*1000),()=>play(panel,t,0,end),'flat full-track');
    full.setAttribute('aria-label','听整首 '+t.title+' '+time(end));
  }
  article.append(panel);
  const meta=el(panel,'div','','line spread');if(t.source?.album)el(meta,'span',t.source.album,'note');
  const badge=view.badge?.(t);if(badge)el(meta,'span',badge,'flag');
  if(currentScene)sceneLink(meta,'定位本段',currentScene,h);
  const edge=h.edge??BgmSearch.edgeLevels(t,a,b);
  el(panel,'p',`全曲 ${time(t.duration_ms)}`+(t.loudness?`　首尾 ${levelText(edge.entry)} → ${levelText(edge.exit)} LUFS`:''),'note');
  const clip={track:t,start_ms:a,end_ms:b};
  if(previous&&!part){
    const j=api.join(previous,clip),box=el(article,'div','','ev');
    el(box,'strong',`从《${previous.track.title}》接入　两侧各 ${sec(j.span_ms)} 秒`);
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
    el(mark,'span',h.cue?`片内 ${sec(h.cue.offset_ms)} 秒有响度峰，原曲 ${time(h.cue.at_ms)}　${levelText(h.cue.lufs)} LUFS`:'目标附近未找到合适的局部响度峰');
    if(h.cue)audition(mark,'▶ 听峰值附近',()=>play(panel,t,Math.max(a,h.cue.at_ms-2000),Math.min(b,h.cue.at_ms+2000)),'phase');
  }
  for(const [i,stage] of h.stages.entries()){
    if(i&&h.joins){
      const at=stage.start_ms,j=h.joins[i-1],turn=h.turns.find(x=>x.at_ms===at);
      const box=el(panel,'div','','ev'),line=el(box,'div','','line');
      audition(line,`▶ 听第 ${sec(at-a)} 秒转折`,()=>play(panel,t,Math.max(a,at-3000),Math.min(b,at+3000)),'phase');
      if(turn){
        const changes=turn.changes.filter(x=>x.gain>0).map(x=>short(x.field)+(x.direction==='rise'?'↑':'↓'));
        el(line,'small',(changes.join('　')||'标签未显示目标方向的变化')+(turn.changes.some(x=>x.unknown_ms)?'　含未判':'')+`（前后各 ${sec(turn.span_ms)} 秒）`);
      }
      joinRow(box,j);
    }
    const row=el(panel,'div','','line labels');
    if(h.stages.length>1)audition(row,`▶ 阶段 ${i+1}　${sec(stage.end_ms-stage.start_ms)} 秒`,()=>play(panel,t,stage.start_ms,stage.end_ms),'phase');
    for(const [w,v] of Object.entries(stage.values)){
      const count=w===api.energyField?v[criteria[i].energy]:v['1']+v['2'];
      const criterion=stage.checks[w],excluded=criterion?.mode==='exclude',pending=stage.pending.includes(w);
      const label=excluded?'排除待核':sec(count)+' 秒'+(pending?'　覆盖待判':'');
      const name=w===api.energyField?'低中高'[+criteria[i].energy]+'能量':short(w);
      const f=el(row,'span',name+' '+label+(v['?']?'　未知 '+sec(v['?'])+' 秒':''),excluded||pending||v['?']?'flag caution':'flag');f.title=`0 档 ${sec(v['0'])} 秒　1 档 ${sec(v['1'])} 秒　2 档 ${sec(v['2'])} 秒　未知 ${sec(v['?'])} 秒`;
    }
    for(const tag of contextTags)if(Object.hasOwn(stage.values,tag.id)){
      const lead=Math.min(tag.context_ms,stage.start_ms),line=el(panel,'div','','line note');
      if(lead&&view.audio)btn(line,`▶ 连同前 ${sec(lead)} 秒试听`,()=>play(panel,t,stage.start_ms-lead,stage.end_ms));
      if(!view.publicView)el(line,'span',`${short(tag.id)}：${tag.definition}${lead<tag.context_ms?' 此处距曲首不足 '+sec(tag.context_ms)+' 秒。':''}`);
    }
  }
  const parts=t.segments.filter(p=>BgmSearch.intersection(p,a,b)>0);
  const selected=t.clip_notes?.find(n=>n.start_ms===a&&n.end_ms===b);
  const evidence=selected?.note||(view.publicView?'':parts.slice(0,2).map(p=>p.evidence).filter(Boolean).join(' '));
  if(evidence){const note=el(panel,'p');if(view.evidenceLabel)el(note,'strong',view.evidenceLabel+'　');note.append(evidence)}
  if(selected?.scene_note)el(panel,'p','画面建议　'+selected.scene_note);
  const actions=el(panel,'div','','line actions');
  view.actions?.(actions,panel,t,a,b);
  if(view.publicView)btn(actions,'复制片段链接',async()=>{
    const url=new URL(location.href);url.hash=`clip=${encodeURIComponent(id)},${a},${b}`;
    try{await navigator.clipboard.writeText(url.href);notify('已复制片段链接')}
    catch{window.prompt('复制片段链接',url.href)}
  },'flat');
  const playable=Math.min(t.playable_ms??t.duration_ms,view.previewEnd?.(t)??Infinity);
  if(view.audio){
    btn(actions,'前后各 2 秒',()=>play(panel,t,Math.max(0,a-2000),Math.min(playable,b+2000)));
    btn(actions,'原曲定位',()=>play(panel,t,0,playable,a));
  }
  if(!part)btn(actions,'设为前段，比较接缝',()=>{previous=clip;search();$('previous').scrollIntoView({block:'nearest'})},'flat');
  if(!part&&!view.publicView)btn(actions,'导出依据',()=>{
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
  const details=el(panel,'details');el(details,'summary',view.publicView?`查看 ${parts.length} 段 AI 听感和标签`:`查看 ${parts.length} 段原始依据和档位　${coverage}`);
  details.ontoggle=()=>{if(!details.open||details.children.length>1)return;
    el(details,'p','分段边界是估计位置，不一定是自然转折。0 无，1 次要，2 主导，? 未知。','note');
    for(const d of differences){
      const line=el(details,'div','','line');
      const text=v=>d.field===api.energyField?({'0':'低','1':'中','2':'高'}[v]??'未知'):({'0':'无','1':'次要','2':'主导'}[v]??'未知');
      audition(line,'▶ '+range(d.start_ms,d.end_ms),()=>play(panel,t,Math.max(0,d.start_ms-1000),Math.min(playable,d.end_ms+1000)));
      el(line,'small',`阶段 ${d.phase+1}　${short(d.field)}：首遍${text(d.primary)}，复听${text(d.repeat)}。试听含前后各 1 秒。`);
    }
    for(const [i,s] of h.stages.entries())for(const [w,x] of Object.entries(s.checks)){
      const prefix=`阶段 ${i+1}　${short(w)}：`;
      const note=x.mode==='must'?`首遍听出 ${sec(x.primary_positive_ms)} 秒，需 ${sec(x.target_ms)} 秒。未知 ${sec(x.unknown_ms)} 秒，另有 ${sec(x.contrary_positive_ms)} 秒与其他阳性记录相冲突。`
        :`首遍明确无 ${sec(x.primary_absent_ms)} 秒，未知 ${sec(x.unknown_ms)} 秒。现有记录未见阳性，排除仍需复听。`;
      const simple=x.mode==='must'?`覆盖 ${sec(x.primary_positive_ms)} 秒，要求 ${sec(x.target_ms)} 秒。`:'未发现排除项，请试听确认。';
      el(details,'p',prefix+(view.publicView?simple:note),'note');
    }
    for(const p of candidate.prior){
      const words=p.positive.filter(w=>h.stages.some(s=>s.checks[w] && BgmSearch.intersection(s,p.start_ms,p.end_ms)>0));
      if(!words.length)continue;
      const source=view.protocols?.[p.protocol]??p.protocol;
      el(details,'p',`${source} ${p.clip}　${range(p.original_start_ms,p.original_end_ms)} 有记录听出${words.map(short).join('、')}。该记录只提供原区间的判断，未计入首遍。`,'note');
    }
    for(const [group,rows] of [['首遍',parts],['独立复听',(t.repeats??[]).filter(p=>BgmSearch.intersection(p,a,b)>0)]])for(const p of rows){
      const x=el(details,'div','','ev'),top=el(x,'div','','line');
      audition(top,'▶ '+range(p.start_ms,p.end_ms),()=>play(panel,t,p.start_ms,Math.min(playable,p.end_ms)));
      el(top,'small',[view.publicView?view.evidenceLabel:group,({block:'分块起始',track:'曲首',listener:'块内转折'})[p.boundary]].filter(Boolean).join('　'));
      view.segment?.(top,p);
      if(p.feeling)el(x,'strong',p.feeling);
      if(p.evidence)el(x,'p',p.evidence);
      if(p.scene_note)el(x,'p',p.scene+'　'+p.scene_note);
      if(p.entry&&p.exit)el(x,'p','段首　'+p.entry+'　→　段尾　'+p.exit);
      if(p.risk)el(x,'small',p.risk,'caution');
      el(x,'small',doc.fields.map((key,i)=>short(key)+' '+(key===api.energyField?(['低','中','高'][p.values[i]]??'?'):p.values[i])).join('　'));
      if(p.task)el(x,'small','任务 '+p.task+'　段 '+(p.segment+1));
    }
  };
}
let cached=null,loadRequest=null,lastVolume=100;
function setVolume(value){
  $('volume').value=value;
  if(value)lastVolume=value;
  if(active?.transport.setVolume)active.transport.setVolume(value/100);
  else if(active){active.audio.volume=value/100;active.audio.muted=!value}
  icon($('mute'),value?'speaker':'muted',value?'静音':'取消静音');
}
$('volume').oninput=e=>setVolume(+e.target.value);
$('mute').onclick=()=>setVolume(+$('volume').value?0:lastVolume);
function togglePlayback(){
  if(!active)return;
  if(active.state==='error')active.retry();
  else if(loadRequest)halt();
  else active.transport.toggle();
}
$('togglePlay').onclick=togglePlayback;
$('seek').oninput=e=>active?.transport.seek(+e.target.value);
$('seek').onkeydown=e=>{
  if(!active||!['ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();active.transport.seek(+$('seek').value+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?5000:1000));
};
function paintClip({position,duration,state}){
  const {article,button,a,alt,main,cursor,track}=active;
  active.position=position;
  if(active.state!==state){
    active.state=state;
    const playing=state==='playing'||state==='loading',error=state==='error';
    const glyph=playing?'pause':error||state==='ended'?'reset-icon':'play';
    const label=playing?'暂停':error?'重试':state==='ended'?'重新播放':'继续播放';
    icon($('togglePlay'),glyph,label);
    if(main)icon(button,glyph,label+' '+track.title);
    article.classList.toggle('playing',playing&&!alt);
    $('playStatus').textContent=error?(active.remote?'加载失败，请检查网络后重试':'无法读取本地音源，请检查文件后重试'):'';
    $('togglePlay').classList.toggle('loading',state==='loading');
    $('togglePlay').setAttribute('aria-busy',String(state==='loading'));
    $('playStatus').classList.toggle('err',error);
    $('seek').disabled=error||!!loadRequest;
    if(cursor)cursor.hidden=alt||error;
  }
  const elapsed=time(position===duration?duration:Math.floor(position/1000)*1000);
  if($('clock').textContent!==elapsed||active.elapsed==null){
    $('clock').textContent=active.elapsed=elapsed;
    $('seek').setAttribute('aria-valuetext',`${elapsed} / ${time(duration)}`);
  }
  $('seek').value=position;
  $('seek').style.setProperty('--played',100*position/duration+'%');
  if(!alt&&cursor)cursor.style.left=100*(a+position)/track.duration_ms+'%';
  if(active.timeline)localMix?.paint(position);
}
function halt(){
  if(!active)return;
  serial++;loadRequest?.abort();loadRequest=null;
  const {transport,article,button,cursor}=active;
  transport.close();article.classList.remove('playing');if(cursor)cursor.hidden=true;
  if(active.timeline)localMix?.paint(null);
  icon(button,'play','试听 '+button.dataset.title);
  if($('dock').contains(document.activeElement))button.focus({preventScroll:true});
  active=null;$('dock').hidden=true;
}
$('stop').onclick=halt;
async function play(panel,t,a,b,at=a,alternate=null){
  const timeline=panel.id==='timeline';
  const sequence=timeline&&localMix;
  const src=sequence?null:alternate??view.audio(t);
  if(mixing&&!src&&!sequence)return;
  const remote=sequence?view.cloud:/^https?:\/\//i.test(src);
  halt();const id=serial,article=panel.closest('.clip-option,article'),button=article.querySelector('.listen');
  const audio=sequence?null:new Audio(),alt=!timeline&&(!!alternate||String(api.idOf(t))!==button.dataset.id);
  const transport=sequence?localMix.preview():clipTransport(audio,a,b,paintClip);
  active={panel,article,button,a,b,remote,track:t,alt,audio,transport,timeline,cursor:article.querySelector('.playhead'),
    main:!alt&&button.dataset.start===String(a)&&button.dataset.end===String(b),retry:()=>play(panel,t,a,b,sequence?active.position:at,alternate)};
  $('dock').hidden=false;setVolume(+$('volume').value);
  $('now').title=$('now').textContent=timeline?(remote?'整段拼接　在线试听':'整段拼接　本地试听'):
    [t.title,api.idOf(t),view.label?.(t,alternate)].filter(Boolean).join('　');
  $('sourceRange').textContent=(timeline?'演出 ':'原曲 ')+range(a,b);
  $('length').textContent=time(b-a);$('seek').max=b-a;
  paintClip({position:at-a,duration:b-a,state:'loading'});
  try{
    if(sequence)return transport.play(at-a);
    // The desktop preview serves whole files but cannot reliably serve MP3 byte ranges.
    if(!remote&&location.protocol==='oc-preview:'){
      if(cached?.src!==src){
        loadRequest=new AbortController();$('seek').disabled=true;
        const response=await fetch(src,{signal:loadRequest.signal});
        if(!response.ok)throw new Error('读取音源失败：'+response.status);
        const blob=await response.blob();if(serial!==id)return;
        loadRequest=null;if(cached)URL.revokeObjectURL(cached.url);
        cached={src,url:URL.createObjectURL(blob)};
      }
      audio.src=cached.url;
    }else audio.src=src;
    $('seek').disabled=false;await transport.play(at-a);
  }catch{if(serial===id){loadRequest=null;paintClip({position:at-a,duration:b-a,state:'error'})}}
}
function openLocation(){
  try{
    if(timelineEnabled&&location.hash.startsWith('#mix='))return openTimeline(location.hash);
    apply(!location.hash&&view.browseFirst?{phases:[defaults()]}:libraryLinks.open(location.hash),true);
  }
  catch(e){
    halt();clearRecord();phases=[defaults()];index=0;mode='prefer';hits=[];shown=0;request=null;currentScene=null;
    localMix?.dispose();localMix=null;mixing=false;
    if(timelineEnabled)updateArrangement();
    for(const field of ['q','at','cue','category','trackVersion','shape','ranking','scene','sceneInfo','support']){
      if($(field).matches('input,select'))$(field).value='';else $(field).textContent='';
    }
    $('per').value='1';draw();$('cards').replaceChildren();$('more').hidden=true;$('matches').textContent='定位失败';
    $('feedback').textContent=e.message;
  }
}
if(timelineEnabled)setupTimeline();
window.addEventListener('hashchange',openLocation);openLocation();
