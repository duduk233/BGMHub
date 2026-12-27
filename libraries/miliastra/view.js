'use strict';
function libraryView(doc,examples,prefix){
  const game=doc.info.clock==='game_file_7.3';
  const cloud=game&&(/^https:\/\//.test(prefix)||prefix==='/bgm/');
  const offline=game&&doc.info.format==='miliastra-web-1'&&prefix==='./bgm/';
  const preview=cloud||offline;
  const localLibrary=offline||game&&!cloud&&doc.tracks.length>0&&doc.tracks.every(t=>typeof t.game_file==='string'&&t.game_file.length);
  if(preview&&(!prefix.endsWith('/')||doc.tracks.some(t=>!Number.isSafeInteger(t.bgm_id)||
      !['album','game'].includes(t.preview_source))))throw Error('试听配置不完整');
  const shortcuts=[['迎战推进',examples[0].request],
    ['轻快日常',{phases:[{ms:20000,prefer:['轻盈','俏皮','拨弦']}]}],
    ['紧张转开阔',{phases:[{ms:10000,prefer:['紧张','压迫']},{ms:18000,prefer:['开阔','激昂']}]}],
    ['安静对白',{phases:[{ms:30000,prefer:['平静','温柔'],energy:'0'}]}],
    ['第 21 秒爆发',examples[1].request]];
  const rescue=__RESCUE__;
  if(game){examples.push(rescue);shortcuts.push(['援军抵达',rescue.request])}
  function actions(row,panel,t,a,b){
    const url='bgm-73-alignment.html#'+t.bgm_id;
    if(game){
      const x=a-t.source.game_minus_album_ms,y=b-t.source.game_minus_album_ms;
      if(t.source.annotation==='album'&&x>=0&&y<=t.album_end_ms)
        btn(row,'听专辑版 '+range(x,y),()=>play(panel,t,x,y,x,t.album_file),'phase');
      el(row,'a','查看音源对照','note').href=url;
      return;
    }
    const m=doc.alignment?.[t.bgm_id];
    if(!m||t.source.audio)return;
    const start=a+m.shift_ms,end=b+m.shift_ms;
    const gap=m.unverified.find(w=>w.start_ms<b&&a<w.end_ms);
    const warning=start<0||end>m.duration_ms?'超出游戏文件范围':gap?(gap.reason==='quiet'?'包含低电平区间':'局部波形需复核'):null;
    if(warning)el(row,'span',warning+'，暂不换算游戏文件时间。','flag caution');
    else {
      btn(row,'▶ 听游戏版 '+range(start,end),()=>play(panel,t,start,end,start,m.file),'phase');
      btn(row,'复制游戏文件时间',async()=>{
        const text=`BGM ${t.bgm_id} ${t.title}　7.3 游戏文件 [${sec(start)}, ${sec(end)}) 秒　节点时间待验证`;
        try{await navigator.clipboard.writeText(text);notify('已复制游戏文件时间')}catch{window.prompt('复制游戏文件位置',text)}
      },'flat');
    }
    el(row,'a','核对波形偏移','note').href=url;
  }
  return {
    collection:'千星奇域 7.3',evidenceLabel:'AI 听感',
    publicView:doc.info.format==='miliastra-web-1',cloud,localLibrary,cloudPrefix:preview?prefix:null,
    name:'千星奇域 7.3',bookmarkName:cloud?'千星奇域 7.3 \u00b7 云端试听':null,
    note:offline?'本地试听，按游戏时间定位':cloud?'':(game?'游戏音源':doc.alignment?'标注音源与游戏对照':'标注音源')+'　模型标注，节点时间待实测',
    groups:{'fit.region':'地域意象','fit.element':'元素意象','fit.theme':'主题意象'},
    protocols:{midpoint:'旧中点',context:'上下文实验',isolated:'定向复听',long:'长窗实验'},
    clock:cloud?'原曲':game?'7.3 游戏文件':'本地试听',copyNote:game&&!cloud?'　节点时间待实测':'',shortcuts,actions:preview?null:actions,
    audio:t=>preview?`${prefix}${t.bgm_id}.mp3`:t.game_file??(t.source.audio==='game_7.3'?'bgm-tag/game-audio-73/audio/':prefix)+encodeURIComponent(t.source_file),
    previewEnd:t=>preview&&t.preview_source==='album'?t.album_end_ms:null,
    label:preview?null:(t,alt)=>game&&alt?'专辑版':alt||t.source.audio?'游戏文件':'',
    badge:preview?null:t=>t.source.audio?(game?(t.source.annotation==='native'?'游戏版判听':'专辑标签已对齐'):'7.3 游戏音源'):'',
    scene(box,s){if(game&&!preview&&s.number===examples.length)el(box,'a','试听 A 修订版').href='bgm-73-rescue-v2.html'},
    segment(top,p){if(!preview&&p.album_start_ms!=null)el(top,'small','原始答卷对应专辑 '+range(p.album_start_ms,p.album_end_ms))}
  };
}
