/* Adapt the fixed queries to editable controls. Keep scoring and hard filters in search.js. */
'use strict';
function segmentSelection(segments,a,b){
  const selected=[];
  segments.forEach((p,i)=>{if(p.start_ms<b&&a<p.end_ms)selected.push(i+1)});
  const label=selected.length>1?`${selected[0]}–${selected.at(-1)}`:String(selected[0]??'');
  return {selected,label};
}
function sceneLinks(doc,api,examples){
  const short=i=>doc.fields[i].split('.').at(-1);
  const core=doc.spec.tags.filter(t=>t.use==='core').map(t=>t.id);
  function form(request){
    const q=api.compile(request.phases,request);
    if(q.steps.length>6||q.steps.some(p=>p.ms>3600000)||![1,2,3,8].includes(request.perTrack??1)||
       Object.keys(request.source??{}).some(k=>k!=='category'&&!(k==='version'&&api.sourceFields.includes(k))))throw Error('场景超出本页可编辑范围。');
    const phases=q.steps.map(p=>({ms:p.ms,energy:p.energy,must:p.must.map(short),
      prefer:p.prefer.map(short),exclude:p.exclude.map(short)}));
    // Show all available alternatives in the player. Only the blind pack is capped at three.
    const out={phases,shape:q.shape,cue_ms:q.cue,source:{...request.source},query:request.query??'',
      perTrack:request.perTrack??1,limit:Math.max(2000,doc.tracks.length*(request.perTrack??1))};
    if(request.at_ms!=null)out.at_ms=request.at_ms;
    if(q.ranking)out.ranking=q.ranking;
    return out;
  }
  const scenes=examples.map(({name,request},i)=>({name,number:i+1,request:form(request)}));
  const signatures=scenes.map(s=>JSON.stringify(s.request));
  function identify(request){
    if(request.at_ms!=null||request.query)return null;
    return scenes[signatures.indexOf(JSON.stringify(form(request)))]??null;
  }
  function open(hash){
    if(!hash||hash==='#')return form(scenes[0]?.request??{phases:[{ms:doc.default_ms??25000}]});
    const m=/^#(?:scene=([1-9]\d*)(?:&|$))?(?:clip=([^,&#]+),(\d+),(\d+))?$/.exec(hash);
    if(!m||hash.endsWith('&'))throw Error('请检查场景编号、BGM ID 和起止毫秒。');
    const scene=m[1]?scenes[Number(m[1])-1]:null;
    if(m[1]&&!scene)throw Error('未找到这个场景编号。');
    if(!m[2])return form(scene.request);
    const id=decodeURIComponent(m[2]);
    if(!api.validId(id))throw Error('无效的曲目 ID');
    const a=Number(m[3]),b=Number(m[4]);
    if(![a,b].every(Number.isSafeInteger)||a>=b)throw Error('请检查起止毫秒。');
    const request=scene?.request??{phases:[{ms:b-a,prefer:core}]};
    if(request.phases.reduce((total,p)=>total+p.ms,0)!==b-a)throw Error('区间长度与场景时长不符。');
    return form({...request,query:id,at_ms:a});
  }
  function link(scene,hit){
    return '#scene='+scene.number+(hit?'&clip='+clip(hit):'');
  }
  const clip=hit=>[encodeURIComponent(api.idOf(hit)),hit.start_ms,hit.end_ms].join(',');
  function sameData(a,b){
    // Object key order may change after saving JSON; phase and evidence order must be preserved.
    const ordered=(_,v)=>v && typeof v==='object' && !Array.isArray(v)?
      Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v;
    return JSON.stringify(a,ordered)===JSON.stringify(b,ordered);
  }
  function address(request,hit){
    const scene=identify(request);
    if(scene)return link(scene);
    if(request.at_ms==null||!hit)return '';
    const base=identify({...request,query:'',at_ms:null});
    if(base)return link(base,hit);
    const plain='#clip='+clip(hit);
    return sameData(form(request),open(plain))?plain:'';
  }
  function restore(data){
    if(!data?.info || !data.request || !data.candidate || Object.keys(data).length!==3)
      throw Error('请选择本页「导出依据」保存的 JSON 文件。');
    if(!sameData(doc.info,data.info))throw Error('曲库或标注版本不同，请核对导出文件。');
    const request=form(data.request),c=data.candidate;
    if(!sameData(request,data.request))throw Error('原查询含本页无法复现的条件。');
    // The imported record is only a reference. Rebuild every displayed field from this library.
    const hits=api.find(request);
    const i=hits.findIndex(h=>api.idOf(h)===api.idOf(c)&&h.start_ms===c.start_ms&&h.end_ms===c.end_ms);
    if(i<0||!sameData(api.describe(hits[i]),c))throw Error('当前查询无法复现这份依据，已保留原页面。');
    const pinned=form({...request,query:String(api.idOf(c)),at_ms:c.start_ms});
    return {request,pinned,rank:i+1};
  }
  return {form,scenes,identify,open,link,address,restore};
}
if(typeof module!=='undefined')module.exports={sceneLinks,segmentSelection};
