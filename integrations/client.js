/* DSH Web: an atomic tool view. The timeline mixes only files picked on this card. */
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
    function usePlayer(a,b,src){
      const [playing,setPlaying]=React.useState(false),[error,setError]=React.useState(false);
      const [position,setPosition]=React.useState(a);
      const ref=React.useRef(null);
      React.useEffect(()=>()=>{ref.current?.release()},[]);
      function open(){
        if(!src)return null;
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
        audio.preload='none';audio.src=src;
        player.start=ms=>{
          setError(false);setPosition(ms);audio.currentTime=ms/1000;
          audio.play().catch(e=>{if(e.name!=='AbortError')fail()});arm();
        };
        return player;
      }
      function toggle(){
        const player=open();
        if(!player)return;
        if(!player.audio.paused)player.audio.pause();else player.start(position>=b?a:position);
      }
      function seek(ms){
        if(ms>=b){ref.current?.release();setPosition(b);return}
        setPosition(ms);
        if(ref.current){ref.current.audio.currentTime=ms/1000;ref.current.arm()}
      }
      const reset=()=>{ref.current?.release();setPosition(a);setError(false)};
      return {position,playing,error,open,toggle,seek,reset};
    }
    function progress(title,a,b,{position,seek}){
      const elapsed=clock(position>=b?b-a:Math.floor((position-a)/1000)*1000),duration=clock(b-a);
      return h('div',{style:{...line,marginTop:6}},
        h('input',{type:'range',min:0,max:b-a,step:1,value:position-a,'aria-label':title+'进度',
          'aria-valuetext':`${elapsed} / ${duration}`,onChange:e=>seek(a+Number(e.target.value)),
          onKeyDown:e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){
            e.preventDefault();seek(Math.min(b,Math.max(a,position+(e.key==='ArrowLeft'?-1000:1000))));
          }},style:{accentColor:blue,minWidth:0,flex:1,cursor:'pointer',height:28}}),
        h('span',{style:{fontVariantNumeric:'tabular-nums',whiteSpace:'nowrap'}},`${elapsed} / ${duration}`));
    }
    function Card({cue}){
      const {bgm_id:id,title,start_ms:a,end_ms:b,segments}=cue;
      const player=usePlayer(a,b,`https://oss.070077.xyz/bgm/${id}.mp3`);
      const {position,playing,error,toggle,open}=player;
      const label=(error?'重试 ':playing?'暂停 ':position>=b?'重新播放 ':'试听 ')+title;
      const url=`https://bgm.070077.xyz/#clip=${id},${a},${b}`;
      const inside=segments.filter(p=>valid(p)&&p.start_ms<b&&p.end_ms>a);
      return h('section',{style:{borderRadius:18,background:'#f1f6ff',padding:'13px 16px',color:'#192e4b',fontSize:13,lineHeight:1.5}},
        h('div',{style:line},
          h('button',{type:'button','aria-label':label,onClick:toggle,style:{...flat,background:blue,color:'white',borderRadius:'50%',width:42,height:42,flexShrink:0,fontSize:17}},playing?'Ⅱ':'▶'),
          h('div',{style:{flex:1,minWidth:0,overflowWrap:'anywhere'}},
            h('strong',{style:{fontSize:15}},title),
            h('div',{style:{color:'#475970'}},`${id}　${clock(a)} – ${clock(b)}`,cue.uncertain?'　待确认':'')),
          h('a',{href:url,target:'_blank',rel:'noreferrer',style:{color:blue,flexShrink:0}},'原曲 ↗')),
        progress(title+' 选段',a,b,player),
        typeof cue.clip_note==='string'&&h('div',{style:{marginTop:6}},cue.clip_note),
        typeof cue.clip_scene==='string'&&h('div',{style:{color:'#215f57'}},'画面建议　'+cue.clip_scene),
        error&&h('div',{role:'alert'},'试听失败，请重试或打开原曲。'),
        inside.length>0&&h('details',{style:{marginTop:5}},
          h('summary',{style:{cursor:'pointer',color:blue}},`AI 听感　${inside.length} 段`),
          ...inside.map((p,i)=>h('div',{key:i,style:{...line,marginTop:6,alignItems:'baseline'}},
            h('button',{type:'button',style:{...flat,flexShrink:0},onClick:()=>open().start(Math.max(a,p.start_ms))},'▶ '+clock(Math.max(a,p.start_ms))),
            h('span',null,typeof p.feeling==='string'&&h('strong',null,p.feeling+'　'),
              typeof p.ai_note==='string'?p.ai_note:'暂无描述',
              typeof p.entry==='string'&&typeof p.exit==='string'&&h('small',{style:{display:'block'}},'标注段首　'+p.entry+'　→　段尾　'+p.exit),
              typeof p.scene_note==='string'&&h('small',{style:{display:'block',color:'#215f57'}},'画面建议　'+p.scene_note),
              typeof p.risk==='string'&&h('small',{style:{display:'block',color:'#805312'}},p.risk))))));
    }
    // Keep the executable timeline bounded even when reopening edited conversation data.
    function validTimeline({clips,joins,duration_ms:total,crossfade_ms:fade}){
      if(clips.length<2||clips.length>6||!Array.isArray(joins)||joins.length!==clips.length-1||
        !Number.isSafeInteger(total)||total<1||total>600000||!Number.isSafeInteger(fade)||fade<0||fade>5000)return false;
      let cursor=0;
      for(const [i,c] of clips.entries()){
        const {timeline_start_ms:a,timeline_end_ms:b}=c;
        if(a!==cursor||!Number.isSafeInteger(b)||b<=a||b>total||b-a<fade||c.end_ms>3600000||
          c.end_ms-c.start_ms!==b-a+(i<clips.length-1?fade:0)||(i&&joins[i-1]?.at_ms!==a))return false;
        cursor=b;
      }
      return cursor===total;
    }
    // BEGIN shared browser mixer
    // One decode per source. Keep just the faded intervals, in floating point.
    // The overlap is at most one stage, so at most two clips contribute per frame.
    async function decodeMix({clips,crossfade_ms:fade},files,active,report){
      if(!window.OfflineAudioContext)throw Error('浏览器不支持音频合成，请换用支持 Web Audio 的浏览器。');
      const decoder=new window.OfflineAudioContext(2,1,48000),parts=[];
      let count=0;
      for(const [id,file] of files){
        if(!active())return;
        report(`正在准备音频 ${++count}/${files.size}　曲目 ${id}`);
        if(file.size>128*1024*1024)throw Error(`${id} 超过 128 MiB，请用本地 render 导出。`);
        let source;
        const inputBytes=await file.arrayBuffer();
        if(!active())return;
        try{source=await decoder.decodeAudioData(inputBytes)}
        catch{throw Error(`${id} 无法解码，请使用支持该音频格式的浏览器。`)}
        if(!active())return;
        if(source.numberOfChannels>2||source.sampleRate!==48000)throw Error(`${id} 请使用单声道或立体声原曲。`);
        for(const [i,c] of clips.entries()){
          if(c.bgm_id!==id)continue;
          if(source.length<c.end_ms*48)throw Error(`${id} 长度不足，需要到 ${clock(c.end_ms)}。`);
          const start=c.start_ms*48,length=(c.end_ms-c.start_ms)*48,offset=c.timeline_start_ms*48;
          const body=(c.timeline_end_ms-c.timeline_start_ms)*48,overlap=i?fade*48:0;
          const audio=decoder.createBuffer(source.numberOfChannels,length,48000);
          let peak=0;
          for(let ch=0;ch<audio.numberOfChannels;ch++){
            const data=audio.getChannelData(ch);
            data.set(source.getChannelData(ch).subarray(start,start+length));
            for(let j=0;j<overlap;j++)data[j]*=j/overlap;
            for(let j=overlap;j<body;j++)peak=Math.max(peak,Math.abs(data[j]));
            for(let j=body;j<length;j++)data[j]*=(length-j)/(length-body);
          }
          parts[i]={audio,offset,body,overlap,peak};
        }
      }
      return parts;
    }
    function mixChannel(part,ch){
      return part.audio.getChannelData(Math.min(ch,part.audio.numberOfChannels-1));
    }
    // Only the overlaps need rescanning on a fader move. Measure the sum, including
    // phase cancellation, before applying one master trim to both stereo channels.
    function mixLevels(parts,percent=parts.map(()=>100),normalize=false){
      const gains=percent.map(v=>v/100);
      let peak=0;
      for(const [i,p] of parts.entries()){
        peak=Math.max(peak,p.peak*gains[i]);
        if(!p.overlap)continue;
        const prev=parts[i-1];
        for(let ch=0;ch<2;ch++){
          const a=mixChannel(prev,ch),b=mixChannel(p,ch);
          for(let j=0;j<p.overlap;j++)
            peak=Math.max(peak,Math.abs(a[prev.body+j]*gains[i-1]+b[j]*gains[i]));
        }
      }
      if(!Number.isFinite(peak))throw Error('音频采样值无效。');
      const scale=peak>0&&normalize?10**(-1/20)/peak:peak>1?1/peak:1;
      return {peak,scale,gains:gains.map(g=>g*scale)};
    }
    function mixWav(parts,{gains}){
      const last=parts[parts.length-1],bytes=(last.offset+last.body)*4;
      const buffer=new ArrayBuffer(44+bytes),wav=new DataView(buffer);
      const tag=(offset,text)=>{for(let i=0;i<text.length;i++)wav.setUint8(offset+i,text.charCodeAt(i))};
      tag(0,'RIFF');wav.setUint32(4,36+bytes,true);tag(8,'WAVEfmt ');wav.setUint32(16,16,true);
      wav.setUint16(20,1,true);wav.setUint16(22,2,true);wav.setUint32(24,48000,true);
      wav.setUint32(28,192000,true);wav.setUint16(32,4,true);wav.setUint16(34,16,true);
      tag(36,'data');wav.setUint32(40,bytes,true);
      for(const [i,p] of parts.entries()){
        const prev=parts[i-1];
        for(let ch=0;ch<2;ch++){
          const input=mixChannel(p,ch),tail=p.overlap?mixChannel(prev,ch):null;
          for(let j=0,at=44+4*p.offset+2*ch;j<p.body;j++,at+=4){
            let sample=input[j]*gains[i];
            if(j<p.overlap)sample+=tail[prev.body+j]*gains[i-1];
            wav.setInt16(at,Math.max(-32768,Math.min(32767,Math.round(sample*32768))),true);
          }
        }
      }
      return new Blob([buffer],{type:'audio/wav'});
    }
    // END shared browser mixer
    async function mixFiles(plan,files,active,report){
      const parts=await decodeMix(plan,files,active,report);
      if(parts&&active())return mixWav(parts,mixLevels(parts));
    }
    function Timeline({plan}){
      const {clips,duration_ms:total}=plan;
      const input=React.useRef(null),job=React.useRef(null),url=React.useRef(null);
      const files=React.useRef(new Map());
      const [src,setSrc]=React.useState(''),[status,setStatus]=React.useState(''),[error,setError]=React.useState('');
      const player=usePlayer(0,total,src);
      const ids=[...new Set(clips.map(c=>c.bgm_id))];
      function dispose(){
        job.current=null;
        if(url.current)URL.revokeObjectURL(url.current);
        url.current=null;
      }
      React.useEffect(()=>()=>{dispose();files.current.clear()},[]);
      function clear(){
        player.reset();dispose();files.current.clear();setSrc('');setError('');setStatus('');
      }
      async function select(e){
        const picked=Array.from(e.target.files||[]);e.target.value='';
        if(!picked.length)return;
        const additions=new Map();
        for(const file of picked){
          const id=Number(/^([1-9]\d*)\.(?:wav|mp3|flac)$/i.exec(file.name)?.[1]);
          if(!ids.includes(id))continue;
          if(additions.has(id)){setError(`${id} 有多个文件，请只选一份。`);return}
          additions.set(id,file);
        }
        if(!additions.size){setError(`请按曲目 ID 命名，例如 ${ids[0]}.wav。`);return}
        if(src)clear();
        setError('');
        for(const [id,file] of additions)files.current.set(id,file);
        const missing=ids.filter(id=>!files.current.has(id));
        if(missing.length){setStatus('还需选择：'+missing.join('、'));return}
        const token=job.current={},active=()=>job.current===token;
        try{
          const blob=await mixFiles(plan,files.current,active,setStatus);
          if(!active())return;
          url.current=URL.createObjectURL(blob);setSrc(url.current);files.current.clear();setStatus('');
        }catch(err){if(active()){setError(err.message);setStatus('')}}
        finally{if(active())job.current=null}
      }
      const index=clips.findIndex(c=>player.position<c.timeline_end_ms),n=index<0?clips.length-1:index;
      const action=player.playing?'暂停整段':player.position===total?'重新播放整段':'播放整段';
      const pick=()=>input.current?.click();
      const main={...flat,background:blue,color:'white',borderRadius:24,padding:'10px 16px',fontWeight:600};
      return h('section',{'aria-label':'拼接音乐卡片',style:{background:'#e3eeff',color:'#192e4b',borderRadius:20,padding:14,fontSize:13}},
        h('div',{style:{...line,flexWrap:'wrap'}},
          h('strong',{style:{fontSize:16,flex:'1 1 145px',overflowWrap:'anywhere'}},`${n+1}/${clips.length}　${clips[n].title}`),
          h('input',{type:'file',ref:input,hidden:true,multiple:true,accept:'.wav,.mp3,.flac',onChange:select,'aria-label':'选择本地原曲'}),
          src?h('button',{type:'button',style:main,onClick:player.toggle},action):
            h('button',{type:'button',style:main,onClick:pick,disabled:!!job.current},job.current?'拼接中…':files.current.size?'补选原曲':'选择原曲')),
        h('div',{style:{display:'flex',marginTop:12,gap:2}},...clips.map((c,i)=>h('div',{key:i,
          style:{height:7,borderRadius:4,flex:c.timeline_end_ms-c.timeline_start_ms,background:i===n?blue:'#adc9f4'}}))),
        progress('整段',0,total,player),
        h('div',{style:{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,115px),1fr))',gap:5}},
          ...clips.map((c,i)=>h('button',{type:'button',key:i,'aria-current':i===n?'step':undefined,
            onClick:()=>player.seek(c.timeline_start_ms),title:c.title,
            style:{...flat,fontSize:12,background:i===n?'#fff':'transparent',borderRadius:10,padding:8,textAlign:'left',overflowWrap:'anywhere'}},
            h('strong',null,clock(c.timeline_start_ms)),`　${c.bgm_id}`,h('div',null,c.title)))),
        h('div',{style:{...line,flexWrap:'wrap',marginTop:9}},
          src?h('a',{href:src,download:'BGMHub-mix.wav',style:flat},'下载 WAV'):
            h('span',{role:'status',style:{flex:'1 1 155px'}},status||`可多选授权原曲，如 ${ids[0]}.wav。仅在本机拼接。`),
          src&&h('button',{type:'button',style:flat,onClick:pick},'重新选择'),
          (src||files.current.size>0)&&h('button',{type:'button',style:flat,onClick:clear},job.current?'取消':'清除')),
        (error||player.error)&&h('div',{role:'alert',style:{color:'#962526'}},error||'播放失败，请重试或下载 WAV。'));
    }
    function Row({block,toolName,inspect}){
      const text=block.content?.filter(x=>x.type==='text').map(x=>x.text).join('\n')??'';
      const fallback=label=>h('details',null,h('summary',null,'BGMHub　'+label),h('pre',{style:{whiteSpace:'pre-wrap'}},text));
      if(!('kind' in block))return h('span',null,'BGMHub　正在检索…');
      if(block.error?.code==='interrupted'||(block.meta&&typeof block.meta==='object'&&!Array.isArray(block.meta)&&block.meta.stopped===true))return fallback('已停止');
      if(block.isError||block.error)return fallback('检索失败');
      let result;
      try{result=JSON.parse(text)}catch{return fallback('查看结果')}
      const stitched=toolName==='bgmhub_stitch'&&result?.format==='bgmhub-stitch-1';
      const list=stitched?result.clips:toolName==='bgmhub_segments'&&Array.isArray(result?.segments)?result.segments.map(p=>({
        ...p,title:`${result.title}　第 ${p.number} 段`,bgm_id:result.bgm_id,segments:[p]})):result?.candidates;
      if(!Array.isArray(list)||list.length>50||!list.every(c=>valid(c)&&Number.isSafeInteger(c.bgm_id)&&c.bgm_id>0&&
        typeof c.title==='string'&&Array.isArray(c.segments)))return fallback('查看结果');
      if(!list.length)return fallback('没有符合条件的片段');
      if(stitched&&!validTimeline(result))return fallback('查看方案');
      function save(){
        const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));
        const link=document.createElement('a');link.href=url;link.download='timeline.bgmhub.json';link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      function item(c,i){
        const card=h(Card,{key:`${i}:${c.bgm_id}:${c.start_ms}:${c.end_ms}`,cue:c});
        if(!stitched)return card;
        const join=result.joins[i-1],delta=join?.delta_lu;
        function side(key,name,edge){
          const exact=join?.listening?.[key]?.during,phrase=join?.phrase_edges?.[key];
          if(typeof exact==='string')return h('div',null,name+'　'+exact);
          if(typeof phrase==='string')return h('div',null,name+edge+'　'+phrase);
          const rows=join?.segment_context?.[key];
          if(Array.isArray(rows))return rows.map((s,j)=>typeof s?.ai_note==='string'&&
            h('div',{key:key+j},name+'所在段　'+s.ai_note));
        }
        const note=i===0?'':Number.isFinite(delta)?`　接缝 ${delta>0?'+':''}${delta} LU`:'　响度待确认';
        return h('div',{key:i},h('div',{style:{padding:'6px 4px',fontSize:13}},
          `${clock(c.timeline_start_ms)} – ${clock(c.timeline_end_ms)}${note}`,join?.review?'　建议复听':'',
          typeof join?.listening?.note==='string'?h('div',null,join.listening.note):
            join&&h('div',null,side('outgoing','前曲','段尾'),side('incoming','后曲','段首'))),card);
      }
      return h('div',{style:{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:6}},
        h('div',{style:{...line,justifyContent:'space-between',flexWrap:'wrap'}},h('strong',null,stitched?
          `拼接　${clock(result.duration_ms)}　${result.crossfade_ms?result.crossfade_ms+' ms 淡化':'直接切换'}`:`BGMHub　${list.length} 段`),
          stitched&&h('button',{type:'button',onClick:save,style:flat},'保存剪辑方案'),
          inspect&&h('button',{type:'button',onClick:()=>inspect(),style:{...flat,color:'inherit'}},'详情')),
        stitched&&h(Timeline,{key:JSON.stringify(list.map(c=>[c.bgm_id,c.start_ms,c.end_ms,c.timeline_end_ms])),plan:result}),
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
