'use strict';
function libraryView(doc,examples,prefix){
  return {
    name:doc.info.name??'本地曲库',note:'未标注的属性为未知',
    notice(request,hits){
      if(!hits.length||!request.phases.some(p=>p.prefer.length||p.must.length||p.exclude.length||p.energy!=null))return;
      if(hits.every(h=>h.stages.every(s=>Object.values(s.values).every(v=>v['?']===s.end_ms-s.start_ms))))
        return '这些区间缺少所选标签的标注，无法据此区分听感';
    },
    badge:t=>t.segments.length?'':'未标注',
    audio:t=>prefix+t.source_file.split('/').map(encodeURIComponent).join('/')
  };
}
