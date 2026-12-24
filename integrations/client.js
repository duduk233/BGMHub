/* DSH Web: an atomic tool view. No media request until the user presses play. */
'use strict';
window.__ModuleLoader__.load({
  id:'dsh-plugin-bgmhub-miliastra',
  factory(require){
    const React=require('react'),h=React.createElement;
    const blue='#0b57d0';
    const flat={background:'transparent',border:0,color:blue,padding:4,cursor:'pointer',font:'inherit'};
    const line={display:'flex',alignItems:'center',gap:10};
    const clock=ms=>`${Math.floor(ms/60000)}:${String(Math.floor(ms/1000)%60).padStart(2,'0')}`+
      (ms%1000?'.'+String(ms%1000).padStart(3,'0').replace(/0+$/,''):'');
    const valid=p=>p&&[p.start_ms,p.end_ms].every(Number.isSafeInteger)&&p.start_ms>=0&&p.end_ms>p.start_ms;
    let current=null;
    function Card({cue}){
      const {bgm_id:id,title,start_ms:a,end_ms:b,segments}=cue;
      const [playing,setPlaying]=React.useState(false),[error,setError]=React.useState(false);
      const [position,setPosition]=React.useState(a);
      const ref=React.useRef(null);
      React.useEffect(()=>()=>{ref.current?.release()},[]);
      function open(){
        if(ref.current)return ref.current;
        current?.release();
        const audio=new Audio();
        let frame,timer;
        function stopTimer(){cancelAnimationFrame(frame);clearTimeout(timer)}
        function release(){
          stopTimer();audio.onplay=audio.onpause=audio.onerror=audio.ontimeupdate=audio.onended=null;
          audio.pause();audio.removeAttribute('src');audio.load();
          if(current===player)current=null;
          ref.current=null;setPlaying(false);
        }
        function fail(){if(current===player){release();setError(true)}}
        function finish(){release();setPosition(b)}
        function update(){
          if(current!==player)return;
          const ms=Math.round(audio.currentTime*1000);
          if(ms>=b){finish();return}
          setPosition(Math.max(a,ms));
        }
        function tick(){
          update();
          if(current===player&&!audio.paused)frame=requestAnimationFrame(tick);
        }
        function arm(){
          clearTimeout(timer);
          if(current!==player||audio.paused)return;
          timer=setTimeout(()=>{update();arm()},Math.max(50,b-audio.currentTime*1000));
        }
        const player={audio,release,arm};
        current=ref.current=player;
        audio.onpause=()=>{stopTimer();setPlaying(false)};
        audio.onplay=()=>{setPlaying(true);stopTimer();tick();arm()};
        audio.ontimeupdate=update;audio.onended=finish;audio.onerror=fail;
        audio.preload='none';audio.src=`https://oss.070077.xyz/bgm/${id}.mp3`;
        player.start=ms=>{
          setError(false);setPosition(ms);audio.currentTime=ms/1000;
          audio.play().catch(e=>{if(e.name!=='AbortError')fail()});arm();
        };
        return player;
      }
      function toggle(){
        const player=open();
        if(!player.audio.paused)player.audio.pause();else player.start(position>=b?a:position);
      }
      function seek(ms){
        setPosition(ms);
        if(ref.current){ref.current.audio.currentTime=ms/1000;ref.current.arm()}
      }
      const label=(error?'重试 ':playing?'暂停 ':position>=b?'重新播放 ':'试听 ')+title;
      const elapsed=clock(position>=b?b-a:Math.floor((position-a)/1000)*1000);
      const duration=clock(b-a);
      const url=`https://bgmhub.pages.dev/#clip=${id},${a},${b}`;
      const inside=segments.filter(p=>valid(p)&&p.start_ms<b&&p.end_ms>a);
      return h('section',{style:{borderRadius:18,background:'#f1f6ff',padding:'13px 16px',color:'#192e4b',fontSize:13,lineHeight:1.5}},
        h('div',{style:line},
          h('button',{type:'button','aria-label':label,onClick:toggle,style:{...flat,background:blue,color:'white',borderRadius:'50%',width:42,height:42,flexShrink:0,fontSize:17}},playing?'Ⅱ':'▶'),
          h('div',{style:{flex:1,minWidth:0,overflowWrap:'anywhere'}},
            h('strong',{style:{fontSize:15}},title),
            h('div',{style:{color:'#475970'}},`${id} · ${clock(a)} – ${clock(b)}`,cue.uncertain?' · 待确认':'')),
          h('a',{href:url,target:'_blank',rel:'noreferrer',style:{color:blue,flexShrink:0}},'原曲 ↗')),
        h('div',{style:{...line,marginTop:8}},
          h('input',{type:'range',min:0,max:b-a,step:1,value:position-a,'aria-label':title+' 选段进度',
            'aria-valuetext':`${elapsed} / ${duration}`,onChange:e=>seek(a+Number(e.target.value)),
            onKeyDown:e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){
              e.preventDefault();seek(Math.min(b,Math.max(a,position+(e.key==='ArrowLeft'?-1000:1000))));
            }},style:{accentColor:blue,minWidth:0,flex:1,cursor:'pointer',height:28}}),
          h('span',{style:{fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap'}},`${elapsed} / ${duration}`)),
        error&&h('div',{role:'alert'},'试听失败，请重试或打开原曲。'),
        inside.length>0&&h('details',{style:{marginTop:5}},
          h('summary',{style:{cursor:'pointer',color:blue}},`AI 听感 · ${inside.length} 段`),
          ...inside.map((p,i)=>h('div',{key:i,style:{...line,marginTop:6,alignItems:'baseline'}},
            h('button',{type:'button',style:{...flat,flexShrink:0},onClick:()=>open().start(Math.max(a,p.start_ms))},'▶ '+clock(Math.max(a,p.start_ms))),
            h('span',null,typeof p.ai_note==='string'?p.ai_note:'暂无描述')))));
    }
    function Row({block,toolName,inspect}){
      const text=block.content?.filter(x=>x.type==='text').map(x=>x.text).join('\n')??'';
      const fallback=label=>h('details',null,h('summary',null,'BGMHub · '+label),h('pre',{style:{whiteSpace:'pre-wrap'}},text));
      if(!('kind' in block))return h('span',null,'BGMHub · 正在检索…');
      if(block.error?.code==='interrupted')return fallback('已停止');
      if(block.isError||block.error)return fallback('检索失败');
      let result;
      try{result=JSON.parse(text)}catch{return fallback('查看结果')}
      const stitched=toolName==='bgmhub_stitch'&&result?.format==='bgmhub-stitch-1';
      const list=stitched?result.clips:toolName==='bgmhub_segments'&&Array.isArray(result?.segments)?result.segments.map(p=>({
        ...p,title:`${result.title} · 第 ${p.number} 段`,bgm_id:result.bgm_id,segments:[p]})):result?.candidates;
      if(!Array.isArray(list)||list.length>50||!list.every(c=>valid(c)&&Number.isSafeInteger(c.bgm_id)&&c.bgm_id>0&&
        typeof c.title==='string'&&Array.isArray(c.segments)))return fallback('查看结果');
      if(!list.length)return fallback('没有符合条件的片段');
      if(stitched&&(!Array.isArray(result.joins)||result.joins.length!==list.length-1||
         !list.every(c=>Number.isSafeInteger(c.timeline_start_ms)&&Number.isSafeInteger(c.timeline_end_ms))))return fallback('查看方案');
      function save(){
        const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
        const link=document.createElement('a');link.href=url;link.download='timeline.bgmhub.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      function item(c,i){
        const card=h(Card,{key:`${i}:${c.bgm_id}:${c.start_ms}:${c.end_ms}`,cue:c});
        if(!stitched)return card;
        const join=result.joins[i-1],delta=join?.delta_lu;
        const note=i===0?'':Number.isFinite(delta)?` · 接缝 ${delta>0?'+':''}${delta} LU`:' · 响度待确认';
        return h('div',{key:i},h('div',{style:{padding:'6px 4px',fontSize:13}},
          `${clock(c.timeline_start_ms)} – ${clock(c.timeline_end_ms)}${note}`,join?.review?' · 建议复听':''),card);
      }
      return h('div',{style:{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:6}},
        h('div',{style:{...line,justifyContent:'space-between',flexWrap:'wrap'}},h('strong',null,stitched?
          `拼接 · ${clock(result.duration_ms)} · ${result.crossfade_ms?result.crossfade_ms+' ms 淡化':'直接切换'}`:`BGMHub · ${list.length} 段`),
          stitched&&h('button',{type:'button',onClick:save,style:flat},'保存剪辑方案'),
          inspect&&h('button',{type:'button',onClick:()=>inspect(),style:{...flat,color:'inherit'}},'详情')),
        h('div',{style:{display:'grid',gap:6,maxHeight:'min(540px,65vh)',overflowY:'auto'}},
          ...list.map(item)));
    }
    return {inject:['slots'],apply(ctx){
      for(const key of ['bgmhub_search','bgmhub_segments','bgmhub_stitch']){
        ctx.slots.inject('tool.call.toolview',()=>ctx.slots.register({name:'tool.call.toolview',key},Row));
      }
      ctx.effect(()=>()=>current?.release(),'BGMHub audio cleanup');
    }};
  }
});
