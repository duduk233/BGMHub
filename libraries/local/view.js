'use strict';
function libraryView(doc,examples,prefix){
  const versioned=doc.spec.sourceFields?.includes('version');
  const pv=doc.info.format==='genshin-pv-web-1';
  return {
    name:doc.info.name??'本地曲库',note:pv?'使用专辑原曲时间':'未标注的属性为未知',
    publicView:pv,cloud:pv,cloudPrefix:pv?prefix:null,clock:pv?'专辑原曲':undefined,fullTrack:pv,
    evidenceLabel:pv?'AI 听感':undefined,
    collection:versioned?doc.info.name:null,
    browseFirst:versioned,
    scene(box,scene){box.textContent=examples[scene.number-1]?.note??''},
    trackLabel(t){
      const s=t.source;
      if(versioned&&s?.version&&s.zh&&s.en){
        return {title:s.version+' '+s.zh,subtitle:[s.alias,s.en].filter(Boolean).join('　')};
      }
    },
    notice(request,hits){
      if(!hits.length||!request.phases.some(p=>p.prefer.length||p.must.length||p.exclude.length||p.energy!=null))return;
      if(hits.every(h=>h.stages.every(s=>Object.values(s.values).every(v=>v['?']===s.end_ms-s.start_ms))))
        return '这些区间缺少所选标签的标注，无法据此区分听感';
    },
    badge:t=>t.segments.length?'':'未标注',
    mixKey:id=>pv&&/^genshin-pv-[1-7]\.\d$/.test(id)?id.slice(11)+'.ogg':null,
    audio:t=>pv?prefix+encodeURIComponent(t.source.version)+'.ogg':
      prefix+t.source_file.split('/').map(encodeURIComponent).join('/')
  };
}
