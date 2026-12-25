/* The public Miliastra page uses the same search and PCM mixer as the chat card. */
'use strict';
// Track constraints follow the edited phase when another phase is removed.
let pins=new WeakMap(),allowSame=false;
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
  if(!mixing){$('battle').setAttribute('aria-pressed','false')}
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
    for(const [i,c] of plan.clips.entries()){
      shown=i;
      // The outgoing tail belongs to the clip, but is not another story phase.
      card({...c,stages:[c.phase_match],joins:undefined},c);
      const join=plan.joins[i];
      if(!join)continue;
      const row=el($('cards').lastElementChild,'div','','seam line');
      el(row,'strong',`${time(join.at_ms)} 接入`);
      const heard=join.listening;
      if(heard?.note)el(row,'span',heard.note);
      else for(const [key,title,edge] of [['outgoing','前曲','段尾'],['incoming','后曲','段首']]){
        const exact=heard?.[key]?.during,phrase=join.phrase_edges?.[key];
        if(exact)el(row,'span',title+' · '+exact);
        else if(phrase)el(row,'span',title+edge+' · '+phrase);
        else for(const s of join.segment_context?.[key]??[]){
          el(row,'small',title+'所在段 '+range(s.start_ms,s.end_ms)+' · '+s.ai_note);
        }
      }
      joinRow(row,join);
      if(join.suggestion)el(row,'small',`可试将第 ${join.suggestion.lower_clip} 段降低 ${join.suggestion.by_db} dB，未自动调整。`);
    }
  }catch(e){
    localMix?.dispose();localMix=null;$('cards').replaceChildren();
    const box=el($('cards'),'div',e.message,'empty');
    if(query)btn(box,'清除曲目限制',()=>{$('q').value='';search()},'tonal');
    if(args.crossfade_ms)btn(box,'改为直接切换',()=>{$('fade').value='0';search()},'tonal');
  }
}

// Only the private game catalog provides local, directly addressable WAVs.
// Build lazy sources so the shared mixer holds one original at a time.
function libraryFiles(ids,source,base,signal,read=fetch){
  const root=new URL(base);
  if(!['http:','https:'].includes(root.protocol))throw Error('请从本机播放器打开曲库');
  return new Map(ids.map(id=>{
    const url=new URL(source(id),root);
    if(url.origin!==root.origin||!url.pathname.endsWith('.wav'))throw Error('曲库录音路径无效');
    return [id,{async arrayBuffer(){
      const response=await read(url,{signal,redirect:'error'});
      if(!response.ok)throw Error(`读取曲库录音 ${id} 失败，请检查本机播放器。`);
      if(Number(response.headers.get('content-length'))>128*1024*1024)throw Error(`${id} 超过 128 MiB`);
      const bytes=await response.arrayBuffer();
      if(bytes.byteLength>128*1024*1024)throw Error(`${id} 超过 128 MiB`);
      return bytes;
    }}];
  }));
}

function timelineCard(plan){
  const {clips,duration_ms:total}=plan;
  const ids=[...new Set(clips.map(c=>c.bgm_id))];
  const box=el($('cards'),'article');box.id='timeline';
  const line=el(box,'div','','line spread');
  const track={title:'整段拼接',duration_ms:total};
  const listen=btn(line,'',()=>{
    if(active?.timeline)togglePlayback();else play(box,track,0,total);
  },'icon listen');
  Object.assign(listen.dataset,{title:track.title,start:0,end:total});
  listen.disabled=false;icon(listen,'play','播放整段拼接');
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
      else play(box,track,0,total,start);
    });
    jump.style.flexGrow=c.phase.ms;
    jump.title=`${range(start,c.timeline_end_ms)} · ${c.title}`;
    jump.setAttribute('aria-label',`阶段 ${i+1} · ${jump.title}`);
    el(jump,'strong',time(start));el(jump,'span',c.title);
    return jump;
  });
  el(bar,'span','','playhead').hidden=true;
  let job=null,current=-1;
  const preview=()=>sequenceTransport(plan,c=>view.audio(byId.get(c.bgm_id)),paintClip);
  const status=el(box,'p','点 ▶ 连听整段，点时间线跳到任一阶段。','note');
  status.setAttribute('role','status');
  if(view.cloud||location.protocol==='file:'){
    const hash=timelineHash({phases:request.phases.map((p,i)=>({...p,bgm_id:clips[i].bgm_id,at_ms:clips[i].start_ms})),
      crossfade_ms:plan.crossfade_ms,tracks:request.tracks});
    if(hash&&(view.cloud||doc.info.description_review)){
      const open=el(line,'a','用本机曲库导出 WAV','tonal');
      open.href='http://127.0.0.1:18773/bgm-73-description-v5.html'+hash;
      open.target='_blank';open.rel='noopener noreferrer';
      status.textContent+=view.cloud?' WAV 需先启动本机曲库服务。也可保存方案后用 CLI 和已授权的原曲目录导出。':' 导出前先启动同目录的 BGMHub-local.cmd。';
    }
  }else if(view.localLibrary&&['http:','https:'].includes(location.protocol)){
    const save=btn(line,'合成并下载 WAV',async()=>{
      if(job)return;
      const token=job=new AbortController();
      save.disabled=true;cancel.hidden=false;
      try{
        const files=libraryFiles(ids,source,location.href,token.signal);
        const blob=await mixFiles(plan,files,()=>job===token,text=>{status.textContent=text});
        if(job!==token)return;
        const a=document.createElement('a');
        a.href=URL.createObjectURL(blob);a.download='BGMHub-'+sec(total)+'s.wav';a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        status.textContent='已生成 '+sec(total)+' 秒 WAV，正在下载。';
      }catch(e){
        if(job===token)status.textContent=token.signal.aborted?'已取消合成。':e.message;
      }finally{
        if(job===token){job=null;save.disabled=false;cancel.hidden=true}
      }
    },'primary');
    const cancel=btn(line,'取消合成',()=>{
      if(job){job.abort();job=null;save.disabled=false;cancel.hidden=true;status.textContent='已取消合成。'}
    },'flat');
    cancel.hidden=true;
  }
  return {dispose,paint,preview};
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
    job?.abort?.();
    job=null;
  }
  function source(id){return view.audio(byId.get(id))}
}
