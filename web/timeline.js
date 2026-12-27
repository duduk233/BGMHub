/* Use each page's own catalog, source clock and audio resolver. */
'use strict';
// Track constraints follow the edited phase when another phase is removed.
let pins=new WeakMap(),allowSame=false;
const maxGain=300,phaseGains=new WeakMap();
let normalizeMix=false;
const gainValues=()=>phases.map(p=>phaseGains.get(p)??100);
function setTimelineConstraints(data,resetLevels=false){
  if(resetLevels){
    normalizeMix=data?.normalize??false;
    phases.forEach((p,i)=>phaseGains.set(p,data?.gains?.[i]??100));
  }
  pins=new WeakMap();allowSame=data?.tracks==='any'&&!data.version;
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
  $('mixPlans').onkeydown=e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const tabs=[...e.currentTarget.children],i=tabs.indexOf(e.target);
    const next={ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
    if(!Number.isInteger(next))return;
    e.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  };
}
function clearPlanTabs(){
  $('mixPlans').hidden=true;
  $('mixPlans').replaceChildren();
  $('cards').removeAttribute('role');
  $('cards').removeAttribute('aria-labelledby');
}
function updateArrangement(){
  clearPlanTabs();
  $('continuous').setAttribute('aria-pressed',String(!mixing));
  $('cross').setAttribute('aria-pressed',String(mixing));
  $('cross').textContent=trackVersion.value?'同曲拼接':'跨曲拼接';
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
  const {phases:steps,crossfade_ms:fade,query='',tracks='different',version}=data;
  if(!Array.isArray(steps)||steps.length<2||steps.length>6||typeof query!=='string'||query.length>120||
      !['any','different'].includes(tracks)||!Number.isSafeInteger(fade)||fade<0||fade>5000)
    throw Error('请检查拼接阶段和淡化时间。');
  if((data.gains!==undefined&&(!Array.isArray(data.gains)||data.gains.length!==steps.length||
        data.gains.some(v=>!Number.isInteger(v)||v<0||v>maxGain)))||
      (data.normalize!==undefined&&typeof data.normalize!=='boolean'))throw Error('请检查分段音量和归一化设置。');
  if(version!==undefined&&(!version||![...trackVersion.options].some(o=>o.value===version)))
    throw Error('未找到指定版本。');
  const editable=steps.map(({bgm_id,at_ms,...phase})=>{
    if((bgm_id!==undefined&&(!byId.has(bgm_id)||(version&&byId.get(bgm_id).source.version!==version)))||
       (at_ms!==undefined&&(!bgm_id||!Number.isSafeInteger(at_ms)||at_ms<0)))throw Error('请检查指定曲目和起点。');
    return phase;
  });
  const input=libraryLinks.form({phases:editable,query,...(version?{source:{version}}:{})});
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
  const version=trackVersion.value;
  const args={phases:steps,crossfade_ms:Number($('fade').value),...(query?{query}:{}),
    ...(version?{version,tracks:'any'}:allowSame?{tracks:'any'}:{})};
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
  if(version){
    el($('sceneInfo'),'span',`仅在 ${version} 版本内拼接`);
    btn($('sceneInfo'),'改用全部版本',()=>{trackVersion.value='';trackVersion.onchange()},'flat');
  }
  const fixed=steps.flatMap((p,i)=>p.bgm_id?[`阶段 ${i+1}：${p.bgm_id}${p.at_ms==null?'':' @ '+time(p.at_ms)}`]:[]);
  if(allowSame)fixed.push('允许同曲剪接');
  if(fixed.length){
    el($('sceneInfo'),'span',fixed.join('　'));
    btn($('sceneInfo'),version?'解除指定片段':'恢复相邻换曲并解除指定',()=>{setTimelineConstraints(null);search()},'flat');
  }
  if(phases.length<2){
    const box=el($('cards'),'div','当前只有一个阶段。添加下一阶段，分别设置时长和情绪。','empty');
    btn(box,'添加第二阶段',()=>{$('new').click();editPhases()},'tonal');
    return;
  }
  try{
    if(!$('sec').checkValidity())throw Error('请检查阶段时长。');
    if(query.length>120)throw Error('搜索词最多 120 个字符。');
    const base=location.href.split('#')[0];
    const link=(id,h)=>`${base}#clip=${encodeURIComponent(id)},${h.start_ms},${h.end_ms}`;
    const choose=prepareStitch(api,byId,{...args,alternatives:5},(h,stages)=>describeClip(api,byId,h,link,stages),base);
    comparePlans(choose,hash);
  }catch(e){
    localMix?.dispose();localMix=null;clearPlanTabs();$('cards').replaceChildren();
    const box=el($('cards'),'div',e.message,'empty');
    if(query)btn(box,'清除曲目限制',()=>{$('q').value='';search()},'tonal');
    if(args.crossfade_ms)btn(box,'改为直接切换',()=>{$('fade').value='0';search()},'tonal');
  }
}

function comparePlans(choose,hash){
  const plans=[choose()];
  while(plans.length<3){
    const next=choose({avoid:plans});
    if(!next)break;
    plans.push(next);
  }
  $('matches').replaceChildren();
  el($('matches'),'small',`${plans[0].clips.length} 阶段　${sec(plans[0].duration_ms)} 秒`);
  const customIndex=plans.length,tabs=$('mixPlans');
  // Keep tabs mounted while the player and clip cards change, including after a swap.
  function selectTab(selected){
    if(plans.length<2)return;
    tabs.hidden=false;
    $('cards').setAttribute('role','tabpanel');
    plans.forEach((plan,i)=>{
      let tab=tabs.children[i];
      if(!tab){
        tab=btn(tabs,i===customIndex?'我的搭配':`方案 ${i+1}`,()=>{
          if(tab.getAttribute('aria-selected')!=='true')show(i);
        });
        tab.id='mixPlan'+i;
        tab.setAttribute('role','tab');
        tab.setAttribute('aria-controls','cards');
      }
      tab.title=plan.clips.map(c=>c.title).join(' → ');
      tab.tabIndex=i===selected?0:-1;
      tab.setAttribute('aria-selected',String(i===selected));
    });
    $('cards').setAttribute('aria-labelledby',tabs.children[selected].id);
  }
  function show(selected,changed=-1){
    const plan=plans[selected];
    halt();localMix?.dispose();$('cards').replaceChildren();
    const base=plan===plans[0]?hash:plan.mix_url?new URL(plan.mix_url).hash:null;
    const criteria=base==='#mix=rescue'?battleExample:base&&JSON.parse(decodeURIComponent(base.slice(5)));
    function share(){
      updateLocation(criteria&&timelineHash({...criteria,gains:gainValues(),normalize:normalizeMix})||'');
    }
    share();
    selectTab(selected);
    localMix=timelineCard(plan,share);
    for(const [i,c] of plan.clips.entries()){
      shown=i;
      card({...c,id:c.bgm_id,stages:[c.phase_match],joins:undefined},c);
      const article=$('cards').lastElementChild;
      if(plan.joins[i])showSeam(article,plan,i,plan.joins[i]);
      clipChoices(article,plan,i,choose,next=>{
        plans[customIndex]=next;show(customIndex,i);
        notify(`已换入《${next.clips[i].title}》，其他阶段不变`);
      });
    }
    if(changed>=0){
      const row=$('cards').children[changed+1];
      row.querySelector('.listen').focus({preventScroll:true});
      row.scrollIntoView({block:'nearest'});
    }
  }
  show(0);
}

function showSeam(article,plan,i,join){
  const c=plan.clips[i];
  const row=el(article,'div','','seam line');
  el(row,'strong',`${time(join.at_ms)} 接入`);
  const heard=join.listening;
  if(heard?.note)el(row,'span',heard.note);
  else for(const [key,title,edge] of [['outgoing','前曲','段尾'],['incoming','后曲','段首']]){
    const exact=heard?.[key]?.during,phrase=join.phrase_edges?.[key];
    if(exact)el(row,'span',title+'　'+exact);
    else if(phrase)el(row,'span',title+edge+'　'+phrase);
    else for(const s of join.segment_context?.[key]??[]){
      const clip=key==='outgoing'?c:plan.clips[i+1];
      const known=clip.reasons.find(r=>r.scope==='segment'&&r.note===s.ai_note);
      el(row,'small',known?`${title}参照第 ${known.segment} 段，切点需复听`:
        title+'所在段 '+range(s.start_ms,s.end_ms)+'　'+s.ai_note);
    }
  }
  joinRow(row,join);
  if(join.suggestion)el(row,'small',`可试将第 ${join.suggestion.lower_clip} 段降低 ${join.suggestion.by_db} dB，未自动调整。`);
}

function clipChoices(article,plan,i,choose,swap){
  const clip=plan.clips[i],options=clip.alternatives;
  if(!options.length){
    el(article,'small',clip.phase.at_ms!=null?'已指定曲目和起点':'当前条件下暂无其他合适片段','no-options');
    return;
  }
  const details=el(article,'details','','clip-choices');
  el(details,'summary',`备选片段（${options.length}）`);
  details.ontoggle=()=>{
    if(!details.open){
      if(active&&details.contains(active.panel))halt();
      return;
    }
    if(details.children.length>1)return;
    for(const alt of options){
      const fixed=plan.clips.slice();fixed[i]=alt;
      const next=choose({fixed});
      const {bgm_id:id,title,start_ms:a,end_ms:b}=alt;
      const row=el(details,'div','','clip-option');
      const listen=btn(row,'',()=>{
        if(active?.panel===row)togglePlayback();
        else play(row,byId.get(id),a,b);
      },'icon listen');
      Object.assign(listen.dataset,{title,id,start:a,end:b});icon(listen,'play','试听 '+title);
      const text=el(row,'div','','option-body');
      el(text,'strong',title);
      el(text,'small',`${id}　${range(a,b)}`);
      const r=alt.reasons[0];
      el(text,'p',[r.feeling,r.note].filter(Boolean).join('　'));
      const caution=[...r.risks,...r.review];
      if(caution.length)el(text,'small',caution.join('，'),'review');
      const levels=[];
      for(const [name,j] of [['接入',next.joins[i-1]],['接出',next.joins[i]]]){
        if(j)levels.push(name+(j.delta_lu==null?'待复听':` ${j.delta_lu>0?'+':''}${j.delta_lu} LU${j.review?' 需复听':''}`));
      }
      el(text,'small',levels.join('　'));
      const use=btn(row,'换入',()=>swap(next),'tonal');
      use.setAttribute('aria-label',`将《${title}》换入第 ${i+1} 阶段`);
    }
  };
}

// Only the configured catalog can supply audio. A shared link supplies IDs and times.
function libraryFiles(ids,source,base,signal,read=fetch,cloudPrefix=null,
    key=id=>Number.isSafeInteger(id)&&id>0?id+'.mp3':null){
  const root=new URL(base);
  if(!cloudPrefix?.startsWith('https://')&&!['http:','https:'].includes(root.protocol))throw Error('请在网页中打开曲库');
  return new Map(ids.map(id=>{
    const url=new URL(source(id),root);
    const filename=key(id);
    const allowed=cloudPrefix
      ? filename&&(url.protocol==='https:'||url.origin===root.origin)
        &&url.href===new URL(cloudPrefix+filename,root).href
      : url.origin===root.origin&&url.pathname.endsWith('.wav');
    if(!allowed||url.username||url.password)throw Error('曲库录音路径无效');
    return [id,{async arrayBuffer(){
      const response=await read(url,{signal,redirect:'error',credentials:'omit'}).catch(()=>{
        throw Error(`无法读取曲目 ${id}，请检查网络或曲库访问权限后重试。`);
      });
      if(!response.ok)throw Error(`读取曲目 ${id} 失败（HTTP ${response.status}），请稍后重试。`);
      if(Number(response.headers.get('content-length'))>128*1024*1024)throw Error(`${id} 超过 128 MiB`);
      const bytes=await response.arrayBuffer();
      if(bytes.byteLength>128*1024*1024)throw Error(`${id} 超过 128 MiB`);
      return bytes;
    }}];
  }));
}

// Each bar represents catalog loudness in the selected interval, before mixing.
// Drawing from the index keeps the timeline available without loading audio.
function drawMixEnvelope(canvas,track,clip){
  const width=canvas.clientWidth;
  if(!width)return;
  const g=canvas.getContext('2d'),count=Math.max(1,Math.floor(width/3));
  canvas.width=count*6;canvas.height=52;
  g.fillStyle=getComputedStyle(canvas).color;
  const begin=clip.start_ms/100,length=clip.phase.ms/100;
  for(let i=0;i<count;i++){
    const start=Math.floor(begin+length*i/count),end=Math.ceil(begin+length*(i+1)/count);
    let level=-600;
    for(let j=start;j<end;j++)level=Math.max(level,track.loudness[j]??-600);
    const h=Math.max(2,Math.min(50,Math.round(50*10**((level+40)/385))));
    g.beginPath();g.roundRect(i*6,26-h/2,4,h,2);g.fill();
  }
}

function gainControls(box,plan,segments,changed){
  const {clips,duration_ms:total}=plan;
  const area=el(box,'div','','mix-controls');
  const faders=el(area,'section','','mix-faders');
  const top=el(faders,'div','','line');
  el(top,'strong','分段音量');
  el(top,'small','0–'+maxGain+'%');
  const reset=btn(top,'重置音量',()=>{
    normalizeMix=toggle.checked=false;
    phases.forEach(p=>phaseGains.set(p,100));
    sync();changed();
  },'flat');
  const grid=el(faders,'div','','mix-strips');
  const strips=clips.map((clip,i)=>{
    const row=el(grid,'div','','mix-strip');
    const name='第 '+(i+1)+' 段';
    const title=view.trackLabel?.(byId.get(clip.bgm_id))?.title??clip.title;
    const jump=btn(row,'',()=>segments[i].click(),'mix-jump');
    jump.title=segments[i].getAttribute('aria-label');
    jump.setAttribute('aria-label','跳到'+name+'　'+title);
    el(jump,'span',String(i+1).padStart(2,'0'),'mix-index');
    el(jump,'span',title,'mix-title');
    const range=el(row,'input');
    range.setAttribute('aria-orientation','vertical');
    range.title=name+'音量，上推增大，下拉减小';
    const label=el(row,'label','','mix-percent');
    const number=el(label,'input');
    el(label,'span','%');
    for(const input of [range,number]){
      Object.assign(input,{type:input===range?'range':'number',min:0,max:maxGain,step:1});
      input.setAttribute('aria-label',name+(input===range?'音量':'音量百分比'));
      input.oninput=()=>{
        if(!input.validity.valid||input.value==='')return;
        phaseGains.set(phases[i],Number(input.value));
        sync(input);changed();
      };
    }
    number.onchange=()=>{
      if(number.value!==''&&!number.validity.valid){
        number.value=Math.max(0,Math.min(maxGain,Math.round(Number(number.value))));
        number.oninput();
      }
      sync();
    };
    number.onblur=()=>sync();
    return {range,number,row};
  });
  const scale=el(grid,'div','','mix-scale');
  scale.setAttribute('aria-hidden','true');
  for(let v=maxGain;v>=0;v-=100)el(scale,'span',v+'%');
  const output=el(area,'section','','mix-master');
  const info=el(output,'div','','line spread');
  el(info,'strong','整段输出');
  // 48 frames/ms, two channels, 16 bits each, plus the WAV header.
  const bytes=total*192+44;
  el(info,'small',bytes<1000000?Math.ceil(bytes/1000)+' KB':(bytes/1000000).toFixed(1)+' MB');
  el(output,'small','WAV　48 kHz　16 位　双声道','mix-format');
  const fade=$('fade').parentElement;
  output.append(fade);
  const label=el(output,'label','','mix-normalize');
  el(label,'span','整段峰值归一化');
  const toggle=el(label,'input');toggle.type='checkbox';toggle.checked=normalizeMix;
  toggle.setAttribute('aria-describedby','mixMeter');
  toggle.onchange=()=>{normalizeMix=toggle.checked;sync();changed()};
  const meter=el(output,'small','','mix-meter');meter.id='mixMeter';
  function sync(editing){
    const values=gainValues();
    reset.disabled=!normalizeMix&&values.every(v=>v===100);
    strips.forEach(({range,number,row},i)=>{
      const v=values[i];
      if(editing!==number)number.value=v;
      range.value=v;range.setAttribute('aria-valuetext',v+'%');
      range.style.setProperty('--level',100*v/maxGain+'%');
      row.classList.toggle('boost',v>100);
      segments[i].classList.toggle('silent',!v);
    });
    meter.textContent=normalizeMix?'目标峰值 −1 dBFS，保留分段比例':'仅在峰值溢出时降低整段音量';
  }
  sync();
  return {meter,strips,restoreFade(){$('editPhases').before(fade)}};
}

function timelineCard(plan,share){
  const {clips,duration_ms:total}=plan;
  const ids=[...new Set(clips.map(c=>c.bgm_id))];
  const box=el($('cards'),'article');box.id='timeline';
  const line=el(box,'div','','line mix-toolbar');
  const track={title:'整段拼接',duration_ms:total};
  const listen=btn(line,'',()=>{
    if(active?.timeline)togglePlayback();else play(box,track,0,total);
  },'icon listen');
  Object.assign(listen.dataset,{title:track.title,start:0,end:total});
  listen.disabled=false;icon(listen,'play','播放整段拼接');
  const heading=el(line,'strong','整段试听');
  const timing=el(line,'span','','mix-timing');
  const elapsed=el(timing,'b','0:00');
  el(timing,'span',' / '+time(total));
  btn(line,'复制链接',async()=>{
    if(!location.hash){notify('筛选条件过长，请精简后再复制');return}
    try{await navigator.clipboard.writeText(location.href);notify('已复制拼接链接')}
    catch{window.prompt('复制拼接链接',location.href)}
  },'flat');
  const editable=view.cloud||(view.localLibrary&&['http:','https:'].includes(location.protocol));
  const bar=el(box,'div','','timeline-bar');
  const envelopes=typeof ResizeObserver==='function'&&new ResizeObserver(entries=>{
    for(const {target} of entries){
      const clip=clips[Number(target.dataset.index)];
      drawMixEnvelope(target,byId.get(clip.bgm_id),clip);
    }
  });
  const segments=clips.map((c,i)=>{
    const start=c.timeline_start_ms;
    const jump=btn(bar,'',()=>{
      if(active?.timeline&&active.state!=='error')active.transport.seek(start);
      else play(box,track,0,total,start);
    });
    jump.style.flexGrow=c.phase.ms;
    jump.title=`${range(start,c.timeline_end_ms)}　${c.title}`;
    jump.setAttribute('aria-label',`阶段 ${i+1}　${jump.title}`);
    const caption=el(jump,'span','','mix-caption');
    el(caption,'strong',time(start));
    const recording=byId.get(c.bgm_id);
    if(envelopes&&editable&&recording.loudness?.length){
      const words=[...(c.phase.must??[]),...(c.phase.prefer??[])].slice(0,2).map(short);
      if(words.length)el(caption,'span',words.join(' '));
      const canvas=el(jump,'canvas');
      canvas.dataset.index=i;canvas.setAttribute('aria-hidden','true');
      jump.title+='　原曲响度走势';
      envelopes.observe(canvas);
    }else el(jump,'span',view.trackLabel?.(recording)?.title??c.title,'mix-fallback');
    return jump;
  });
  el(bar,'span','','playhead').hidden=true;
  const controls=editable?gainControls(box,plan,segments,changed):null;
  const status=el(box,'p','','note');
  status.setAttribute('role','status');
  let job=null,parts=null,levels=null,current=-1;
  const save=editable&&btn(line,'下载拼接 WAV',download,'primary');
  const cancel=editable&&btn(line,'取消合成',()=>{
    if(active?.timeline&&active.transport.setLevels)halt();
    cancelPreparation();
    save.disabled=false;cancel.hidden=true;status.textContent='已取消合成。';
  },'flat');
  if(cancel)cancel.hidden=true;

  function measure(){
    levels=mixLevels(parts,gainValues(),normalizeMix);
    const {peak,scale}=levels;
    const db=v=>(v>1?'+':'')+(20*Math.log10(v)).toFixed(1)+' dB';
    controls.meter.textContent=peak===0?'整段静音':
      '输出峰值 '+db(peak*scale)+'FS'+(normalizeMix?'　整段调整 '+db(scale):scale<1?'　防削波 '+db(scale):'');
    active?.timeline&&active.transport.setLevels?.(levels);
  }
  function changed(){
    share();
    if(parts)measure();
    if(!job)status.textContent='';
    if(!active?.timeline||active.transport.setLevels||active.state==='error')return;
    // Keep an unedited plan streamable. Switch to the sample-accurate player
    // on the first edit without changing the cursor or the user's pause state.
    const {position,state,transport}=active;
    transport.close();
    active.transport=editedPreview();
    active.transport.setVolume(+$('volume').value/100);
    if(state==='playing'||state==='loading')active.transport.play(position);
    else active.transport.seek(position);
  }
  function prepare(){
    if(parts)return Promise.resolve(parts);
    if(job)return job.pending;
    const token=job=new AbortController();
    cancel.hidden=false;
    const valid=()=>job===token;
    token.pending=Promise.resolve().then(async()=>{
      if(!valid())return;
      const files=libraryFiles(ids,source,location.href,token.signal,fetch,view.cloudPrefix,view.mixKey);
      const decoded=await decodeMix(plan,files,valid,text=>{if(valid())status.textContent=text});
      if(!valid())return;
      parts=decoded;measure();
      status.textContent='';
      return parts;
    }).catch(error=>{
      if(valid()){parts=null;status.textContent=error.message;throw error}
    }).finally(()=>{
      if(valid()){job=null;cancel.hidden=true}
    });
    return token.pending;
  }
  function editedPreview(){
    return mixTransport(total,prepare,()=>levels,paintClip,error=>{status.textContent=error.message});
  }
  function preview(){
    if(editable&&(parts||normalizeMix||gainValues().some(v=>v!==100)))return editedPreview();
    return sequenceTransport(plan,c=>source(c.bgm_id),paintClip);
  }
  async function download(){
    save.disabled=true;
    try{
      const data=await prepare();
      if(!data||data!==parts)return;
      const blob=mixWav(data,levels);
      const a=el(box,'a');
      a.href=URL.createObjectURL(blob);a.download='BGMHub-'+sec(total)+'s.wav';
      a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      status.textContent='已生成 '+sec(total)+' 秒 WAV，正在下载。';
    }catch(error){status.textContent=error.message}
    finally{save.disabled=false}
  }
  return {dispose,paint,preview};
  function paint(position){
    const n=position===null?-1:clips.findLastIndex(c=>c.timeline_start_ms<=position);
    const clockText=time(Math.floor((position??0)/1000)*1000);
    if(elapsed.textContent!==clockText)elapsed.textContent=clockText;
    if(n===current)return;
    current=n;
    segments.forEach((b,i)=>b.classList.toggle('current',i===n));
    controls?.strips.forEach(({row},i)=>row.classList.toggle('current',i===n));
    heading.textContent=n<0?'整段试听':`第 ${n+1} 段`;
    if(n<0)return;
    $('sourceRange').textContent=`阶段 ${n+1}　${clips[n].title}`;
  }
  function dispose(){
    if(envelopes)envelopes.disconnect();
    controls?.restoreFade();
    cancelPreparation();
  }
  function cancelPreparation(){
    job?.abort();
    job=null;parts=levels=null;
  }
  function source(id){return view.audio(byId.get(id))}
}
