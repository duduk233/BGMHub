/* The public Miliastra page uses the same search and PCM mixer as the chat card. */
'use strict';
// Track constraints follow the edited phase when another phase is removed.
let pins=new WeakMap(),allowSame=false;
// Keep only explicitly selected local files while editing in cross-track mode.
// Object URLs and rendered audio always belong to one plan.
const selectedTracks=new Map();
function setTimelineConstraints(data){
  pins=new WeakMap();allowSame=data?.tracks==='any';
  data?.phases.forEach(({bgm_id,at_ms},i)=>{
    if(bgm_id)pins.set(phases[i],at_ms==null?{bgm_id}:{bgm_id,at_ms});
  });
}

function editPhases(){
  sheet(true);
  $('sheet').scrollIntoView({block:'start'});
  $('sec').focus({preventScroll:true});
}
function setupTimeline(){
  $('arrange').hidden=false;
  $('continuous').onclick=$('cross').onclick=e=>{
    const cross=e.currentTarget===$('cross');
    if(cross===mixing)return;
    mixing=cross;search();
  };
  $('battle').onclick=()=>{sheet(false);openTimeline('#mix=rescue');window.scrollTo(0,0)};
  $('editPhases').onclick=editPhases;
  $('fade').onchange=()=>search();
}
function updateArrangement(){
  $('continuous').setAttribute('aria-pressed',String(!mixing));
  $('cross').setAttribute('aria-pressed',String(mixing));
  if(!mixing){$('battle').setAttribute('aria-pressed','false');selectedTracks.clear()}
  $('advanced').hidden=$('ranking').parentElement.hidden=mixing;
  $('mixOptions').hidden=!mixing;
  $('search').lastChild.textContent=mixing?'查看拼接方案':'查找片段';
  $('q').placeholder=mixing?'限定各段的曲名、ID 或专辑':'搜索曲名、ID 或专辑';
  if(mixing)$('previous').hidden=true;
}
function openTimeline(hash){
  // Links carry editable criteria only. Never trust source ranges, titles or URLs in a link.
  if(hash.length>24000)throw Error('拼接链接太长。');
  const data=hash==='#mix=rescue'?battleExample:JSON.parse(decodeURIComponent(hash.slice(5)));
  const {phases:steps,crossfade_ms:fade,query='',tracks='different'}=data;
  if(!Array.isArray(steps)||steps.length<2||steps.length>6||typeof query!=='string'||query.length>120||
      !['any','different'].includes(tracks)||!Number.isSafeInteger(fade)||fade<0||fade>5000)
    throw Error('请检查拼接阶段和淡化时间。');
  const editable=steps.map(({bgm_id,at_ms,...phase})=>{
    if((bgm_id!==undefined&&(!Number.isSafeInteger(bgm_id)||!byId.has(bgm_id)))||
       (at_ms!==undefined&&(!bgm_id||!Number.isSafeInteger(at_ms)||at_ms<0)))throw Error('请检查指定曲目和起点。');
    return phase;
  });
  const input=libraryLinks.form({phases:editable,query});
  $('fade').querySelector('[data-custom]')?.remove();
  if(![...$('fade').options].some(o=>Number(o.value)===fade)){
    const custom=new Option(sec(fade)+' 秒',String(fade));custom.dataset.custom='';$('fade').add(custom);
  }
  $('fade').value=String(fade);
  apply(input,false,true,data);
}
function searchTimeline(){
  if(selectedTracks.size){
    btn($('sceneInfo'),`清除已选原曲（${selectedTracks.size}）`,()=>{selectedTracks.clear();search()},'flat source-clear');
  }
  const query=$('q').value.trim();
  const steps=phases.map(p=>{
    const out={ms:p.ms};
    for(const key of ['must','prefer','exclude','energy'])if(p[key]?.length)out[key]=p[key];
    return {...out,...pins.get(p)};
  });
  const args={phases:steps,crossfade_ms:Number($('fade').value),...(query?{query}:{}),...(allowSame?{tracks:'any'}:{})};
  request={...args,cue_ms:null};
  $('matches').textContent='拼接方案';
  const hash=timelineHash(args);
  $('battle').setAttribute('aria-pressed',String(hash==='#mix=rescue'));
  const scene=libraryLinks.identify({phases,query});
  if(scene)$('scene').value=String(scene.number);
  for(const [button,key] of shortcuts){
    button.setAttribute('aria-pressed',String(!query&&JSON.stringify(JSON.parse(key).phases)===JSON.stringify(phases)));
  }
  revealPreset();
  updateLocation(phases.length>=2&&hash&&query.length<=120?hash:'');
  const fixed=steps.flatMap((p,i)=>p.bgm_id?[`阶段 ${i+1}：${p.bgm_id}${p.at_ms==null?'':' @ '+time(p.at_ms)}`]:[]);
  if(allowSame)fixed.push('允许同曲剪接');
  if(fixed.length){
    el($('sceneInfo'),'span',fixed.join(' · '));
    btn($('sceneInfo'),'恢复相邻换曲并解除指定',()=>{setTimelineConstraints(null);search()},'flat');
  }
  if(phases.length<2){
    const box=el($('cards'),'div','当前只有一个阶段。添加下一阶段，分别设置时长和情绪。','empty');
    btn(box,'添加第二阶段',()=>{$('new').click();editPhases()},'tonal');
    return;
  }
  try{
    if(!$('sec').checkValidity())throw Error('请检查阶段时长。');
    if(query.length>120)throw Error('搜索词最多 120 个字符。');
    const link=(id,h)=>`https://bgm.070077.xyz/#clip=${id},${h.start_ms},${h.end_ms}`;
    const plan={catalog:doc.info.catalog,clock:doc.info.clock,human_validated:false,
      ...stitch(api,byId,args,h=>describeClip(api,byId,h,link))};
    el($('matches'),'small',`${plan.clips.length} 阶段 · ${sec(plan.duration_ms)} 秒`);
    localMix=timelineCard(plan);
    $('sceneInfo').querySelector('.source-clear')?.remove();
    for(const [i,c] of plan.clips.entries()){
      shown=i;
      // The outgoing tail belongs to the clip, but is not another story phase.
      card({...c,stages:[c.phase_match],joins:undefined},c);
      const join=plan.joins[i];
      if(!join)continue;
      const row=el($('cards').lastElementChild,'div','','seam line');
      el(row,'strong',`${time(join.at_ms)} 接入`);
      joinRow(row,join);
      if(join.suggestion)el(row,'small',`可试将第 ${join.suggestion.lower_clip} 段降低 ${join.suggestion.by_db} dB，未自动调整。`);
    }
    localMix.prepare();
  }catch(e){
    localMix?.dispose();localMix=null;$('cards').replaceChildren();
    const box=el($('cards'),'div',e.message,'empty');
    if(query)btn(box,'清除曲目限制',()=>{$('q').value='';search()},'tonal');
    if(args.crossfade_ms)btn(box,'改为直接切换',()=>{$('fade').value='0';search()},'tonal');
  }
}

function timelineCard(plan){
  const {clips,duration_ms:total}=plan;
  const ids=[...new Set(clips.map(c=>c.bgm_id))];
  const urls=new Map();
  const box=el($('cards'),'article');box.id='timeline';
  const line=el(box,'div','','line spread');
  const track={title:'整段拼接',duration_ms:total};
  const listen=btn(line,'',()=>{
    if(active?.timeline)togglePlayback();else play(box,track,0,total);
  },'icon listen');
  Object.assign(listen.dataset,{title:track.title,start:0,end:total});
  listen.disabled=true;icon(listen,'play','请先选择本地原曲');
  const heading=el(line,'strong',`演出 ${time(total)}`);
  btn(line,'复制链接',async()=>{
    if(!location.hash){notify('筛选条件过长，请保存方案');return}
    try{await navigator.clipboard.writeText(location.href);notify('已复制拼接链接')}
    catch{window.prompt('复制拼接链接',location.href)}
  },'flat');
  btn(line,'保存方案',()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}));
    a.download='timeline.bgmhub.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  },'flat');
  const bar=el(box,'div','','timeline-bar');
  const segments=clips.map((c,i)=>{
    const start=c.timeline_start_ms;
    const jump=btn(bar,'',()=>{
      if(active?.timeline&&active.state!=='error')active.transport.seek(start);
      else if(view.cloud||urls.has(null))play(box,track,0,total,start);
      else $('cards').children[i+1].scrollIntoView({block:'center'});
    });
    jump.style.flexGrow=c.phase.ms;
    jump.title=`${range(start,c.timeline_end_ms)} · ${c.title}`;
    jump.setAttribute('aria-label',`阶段 ${i+1} · ${jump.title}`);
    el(jump,'strong',time(start));el(jump,'span',c.title);
    return jump;
  });
  el(bar,'span','','playhead').hidden=true;
  const local=view.cloud?el(box,'details','','local-export'):box;
  if(view.cloud)el(local,'summary','用本地原曲导出 WAV');
  const actions=el(local,'div','','line');
  const input=el(actions,'input');input.type='file';input.hidden=true;input.multiple=true;input.accept='.wav,.mp3,.flac';
  const pick=btn(actions,'选择原曲',()=>input.click(),'primary');
  const download=btn(actions,'下载 WAV',()=>{
    if(!urls.has(null))return;
    const a=document.createElement('a');
    a.href=urls.get(null);a.download='BGMHub-'+sec(total)+'s.wav';a.click();
  },'tonal');download.hidden=true;
  const clear=btn(actions,'清除',reset,'flat');clear.hidden=true;
  const status=el(local,'p','','note');status.setAttribute('role','status');
  const hint=`${view.cloud?'导出 WAV':'浏览器试听'}需先选择已授权的本地原曲：${ids.join('、')}。按 ID 命名，如 ${ids[0]}.mp3。文件不上传。`;
  status.textContent=hint;
  let job=null,current=-1;
  function paint(position){
    const n=position===null?-1:clips.findLastIndex(c=>c.timeline_start_ms<=position);
    if(n===current)return;
    current=n;
    segments.forEach((b,i)=>b.classList.toggle('current',i===n));
    if(n<0){heading.textContent=`演出 ${time(total)}`;return}
    heading.textContent=`${n+1}/${clips.length} · ${clips[n].title}`;
    $('sourceRange').textContent=`阶段 ${n+1} · ${clips[n].title}`;
  }
  function dispose(){
    job=null;
    for(const url of urls.values())URL.revokeObjectURL(url);
    urls.clear();
  }
  function reset(){
    selectedTracks.clear();prepare();
  }
  function source(id){
    if(urls.has(id))return urls.get(id);
    if(view.cloud&&id!=null)return view.audio(byId.get(id));
    notify(id==null?'请先选择本地原曲，等待拼接完成':`请先选择 ${id} 的本地原曲`);
    return null;
  }
  input.onchange=()=>{
    const selected=new Map();
    for(const file of input.files){
      const id=Number(/^([1-9]\d*)\.(?:wav|mp3|flac)$/i.exec(file.name)?.[1]);
      if(!ids.includes(id))continue;
      if(selected.has(id)){status.textContent=`${id} 有多个文件，请只选一份。`;input.value='';return}
      selected.set(id,file);
    }
    input.value='';
    if(!selected.size){status.textContent=`未匹配到原曲。请按曲目 ID 命名，如 ${ids[0]}.mp3。`;return}
    for(const [id,file] of selected){
      if(file.size>128*1024*1024){status.textContent=`${id} 超过 128 MiB。`;return}
    }
    for(const [id,file] of selected)selectedTracks.set(id,file);
    prepare();
  };
  async function prepare(){
    halt();dispose();paint(null);
    download.hidden=true;listen.disabled=!view.cloud;
    icon(listen,'play',view.cloud?'在线播放整段拼接':'请先选择本地原曲');
    pick.hidden=pick.disabled=false;
    clear.hidden=!selectedTracks.size;clear.textContent='清除';
    const files=new Map();
    for(const id of ids){
      const file=selectedTracks.get(id);
      if(file){files.set(id,file);urls.set(id,URL.createObjectURL(file))}
    }
    for(const b of $('cards').querySelectorAll('.track .listen')){
      b.disabled=!view.cloud&&!files.has(Number(b.dataset.id));
      icon(b,'play',b.disabled?`请先选择 ${b.dataset.id} 的本地原曲`:'试听 '+b.dataset.title);
    }
    pick.textContent=files.size?'补选原曲':'选择原曲';
    const missing=ids.filter(id=>!files.has(id));
    if(missing.length){status.textContent=files.size?'还需选择：'+missing.join('、'):hint;return}
    const token=job={};pick.disabled=true;clear.textContent='取消';
    if(!view.cloud)icon(listen,'play','正在准备浏览器试听');
    try{
      const blob=await mixFiles(plan,files,()=>job===token,text=>{status.textContent=text});
      if(job!==token)return;
      urls.set(null,URL.createObjectURL(blob));
      listen.disabled=download.hidden=false;pick.hidden=true;
      if(!active?.timeline)icon(listen,'play','播放整段拼接');
      status.textContent='点 ▶ 在浏览器播放，或点时间线跳转。修改阶段时可复用已选原曲。';
    }catch(e){if(job===token){status.textContent=e.message;if(!view.cloud)icon(listen,'play','请检查本地原曲');pick.textContent='重新选择'}}
    finally{if(job===token){job=null;pick.disabled=false;clear.textContent='清除'}}
  }
  return {source,dispose,paint,prepare,online:()=>view.cloud&&!urls.has(null),
    preview:()=>sequenceTransport(plan,c=>view.audio(byId.get(c.bgm_id)),paintClip)};
}
