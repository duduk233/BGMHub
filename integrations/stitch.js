'use strict';

const battleExample={phases:[
  {ms:15000,prefer:['紧张','压迫','推进']},
  {ms:10000,prefer:['坚定','开阔','激昂','铜管']},
  {ms:15000,prefer:['热血','激昂','推进','打击'],energy:'2'},
  {ms:10000,prefer:['平静','治愈','温柔','开阔'],energy:'0'}
],crossfade_ms:800};

// Only editable criteria belong in a URL, never audio paths, catalog data or model prose.
function timelineHash({phases,crossfade_ms=0,tracks='different',query=''}){
  const steps=phases.map(p=>{
    const out={ms:p.ms};
    for(const k of ['must','prefer','exclude','energy'])if(p[k]?.length)out[k]=p[k];
    for(const k of ['bgm_id','at_ms'])if(p[k]!=null)out[k]=p[k];
    return out;
  });
  const text=JSON.stringify({phases:steps,crossfade_ms,...(tracks==='any'?{tracks}:{}),...(query?{query}:{})});
  if(text===JSON.stringify(battleExample))return '#mix=rescue';
  const hash='#mix='+encodeURIComponent(text);
  return hash.length<=24000?hash:null;
}

// Only use observations made on this exact source interval. A nearby phrase,
// or a different neighbour, cannot vouch for what is heard during this cut.
function listeningAt(left,right,fade){
  const a=left.end_ms-fade,b=right.start_ms;
  function windowAt(track,start,side){
    return track.transition_notes?.find(w=>w.side===side&&w.start_ms===start&&w.end_ms===start+fade);
  }
  const outgoing=windowAt(left.track,a,'out'),incoming=windowAt(right.track,b,'in');
  if(!outgoing&&!incoming)return {};
  const pair=outgoing&&incoming&&outgoing.pairs?.find(p=>
    p.to_id===right.track.bgm_id&&p.to_ms===b&&p.from_start_ms===left.start_ms&&p.to_end_ms===right.end_ms);
  const fields=w=>w?{before:w.before,during:w.during,after:w.after}:null;
  return {listening:{outgoing:fields(outgoing),incoming:fields(incoming),note:pair?.note??null}};
}

// A segment edge describes roughly one or two seconds of that segment. Do
// not transfer it to a cut inside the segment, or promote it to a pair listen.
function phraseEdges(left,right,fade){
  const outgoing=left.track.segments.find(s=>s.end_ms===left.end_ms)?.exit;
  const incoming=right.track.segments.find(s=>s.start_ms===right.start_ms)?.entry;
  const result={};
  if(outgoing||incoming)result.phrase_edges={outgoing:outgoing??null,incoming:incoming??null};
  // Keep the whole annotated intervals when a fade spans several phrases.
  // For a hard cut the two sides occupy opposite half-open intervals.
  const width=fade||1;
  const context=(track,a,b)=>track.segments.filter(s=>
    s.start_ms<b&&s.end_ms>a&&s.feeling&&s.evidence&&!s.alignment_only
  ).map(s=>({start_ms:s.start_ms,end_ms:s.end_ms,feeling:s.feeling,ai_note:s.evidence,
    ...(s.risk?{risk:s.risk}:{})}));
  const before=context(left.track,left.end_ms-width,left.end_ms);
  const after=context(right.track,right.start_ms,right.start_ms+width);
  if(before.length||after.length)result.segment_context={outgoing:before,incoming:after};
  return result;
}

// A fade consumes extra source material from the outgoing track, never timeline time.
function stitch(api,tracks,{phases,crossfade_ms:fade=0,tracks:mode='different',query='',alternatives=0},describe){
  if(!Array.isArray(phases)||phases.length<2||phases.length>6)throw Error('拼接需要 2–6 个阶段');
  if(!Number.isSafeInteger(fade)||fade<0||fade>5000)throw Error('交叉淡化范围为 0–5 秒');
  if(fade&&phases.some(p=>p.ms<fade))throw Error('交叉淡化不能长于任一阶段');
  const duration_ms=phases.reduce((sum,p)=>sum+p.ms,0);
  if(duration_ms>600000)throw Error('拼接总时长最多 10 分钟');
  const layers=phases.map(({bgm_id,at_ms,...phase},i)=>{
    if(at_ms!=null&&!bgm_id)throw Error(`第 ${i+1} 段指定起点时需要 bgm_id`);
    if(bgm_id&&!tracks.has(bgm_id))throw Error(`第 ${i+1} 段未找到曲目 ${bgm_id}`);
    const tail=i===phases.length-1?0:fade;
    // Score the main interval only. During overlap the outgoing tail must respect both
    // exclusion lists. Resolve aliases before deduplication (e.g. 紧张 and emotion.紧张).
    const steps=[phase];
    if(tail){
      const exclude=[...(phase.exclude??[]),...(phases[i+1].exclude??[])];
      steps.push({ms:tail,exclude:[...new Set(exclude.map(w=>api.descriptors[api.resolve(w)].id))]});
    }
    const request={ranking:'emotion',phases:steps,limit:tracks.size*3,
      perTrack:bgm_id?3:1,query:bgm_id?String(bgm_id):query,...(at_ms!=null?{at_ms}:{})};
    const {hits}=api.explain(request);
    const body=tail?api.compile([phase],{ranking:'emotion'}):null;
    const clips=[];
    for(const hit of hits){
      if(bgm_id&&hit.bgm_id!==bgm_id)continue;
      const track=tracks.get(hit.bgm_id);
      const core=body?api.evaluate(track,hit.start_ms,body):hit;
      if(!core)continue;
      const span={track,start_ms:hit.start_ms,end_ms:hit.end_ms};
      clips.push({hit:{...hit,score:core.score},span,score:core.score,uncertain:hit.uncertain,core});
    }
    if(!clips.length)throw Error(`第 ${i+1} 段没有可用片段，请核对时长、起点、硬条件和淡化余量`);
    return {clips,top_tied:clips.filter(c=>c.score===clips[0].score&&c.uncertain===clips[0].uncertain).length};
  });

  // Dynamic programming over adjacent cuts. Pending evidence always ranks last.
  const windows=new WeakMap();
  let paths=[];
  for(const [i,layer] of layers.entries()){
    const next=[];
    for(const clip of layer.clips){
      const pending=Number(clip.uncertain);
      if(!i){next.push({clip,pending,score:clip.score});continue}
      let best;
      for(const prev of paths){
        const left=prev.clip.span,right=clip.span;
        if(mode==='different'&&left.track===right.track)continue;
        const count=prev.pending+pending;
        if(best&&count>best.pending)continue;
        // At a crossfade compare the two overlapping windows at the transition.
        const join=api.join(fade?{...left,start_ms:left.end_ms-fade,
          end_ms:left.end_ms-fade+Math.min(fade,1000)}:left,right,windows);
        const delta=join.delta_lu;
        const penalty=delta===null?0.08:Math.min(12,Math.abs(delta))*0.015;
        const score=prev.score+clip.score-penalty+Math.min(2,join.shared.length)*0.025;
        if(!best||count<best.pending||score>best.score)best={prev,clip,pending:count,score,join};
      }
      if(best)next.push(best);
    }
    if(!next.length)throw Error(`第 ${i+1} 段无法满足相邻换曲要求，请核对曲目限制`);
    paths=next;
  }
  paths.sort((a,b)=>a.pending-b.pending||b.score-a.score);
  const clips=[],joins=[];
  let end=duration_ms;
  for(let path=paths[0],i=phases.length-1;path;path=path.prev,i--){
    const {hit,core,uncertain}=path.clip;
    const start=end-phases[i].ms;
    clips.unshift({...describe(hit),uncertain,timeline_start_ms:start,timeline_end_ms:end,
      phase:phases[i],phase_match:core.stages[0],top_tied:layers[i].top_tied});
    if(path.join){
      const delta=path.join.delta_lu,large=delta!=null&&Math.abs(delta)>=6;
      joins.unshift({at_ms:start,...path.join,...listeningAt(path.prev.clip.span,path.clip.span,fade),
        ...phraseEdges(path.prev.clip.span,path.clip.span,fade),review:delta==null||large,
        suggestion:large?{lower_clip:delta>0?i+1:i,by_db:Math.min(6,Math.round(Math.abs(delta)/2))}:null});
    }
    end=start;
  }
  // Single-stage substitutions only. A new combination still needs a fresh join check.
  if(alternatives)for(const [i,chosen] of clips.entries()){
    const neighbors=[clips[i-1]?.bgm_id,clips[i+1]?.bgm_id];
    chosen.alternatives=[];
    for(const {hit,uncertain} of layers[i].clips){
      if(hit.bgm_id===chosen.bgm_id&&hit.start_ms===chosen.start_ms)continue;
      if(mode==='different'&&neighbors.includes(hit.bgm_id))continue;
      if(!chosen.uncertain&&uncertain)continue;
      const bodyEnd=hit.start_ms+phases[i].ms;
      if(!tracks.get(hit.bgm_id).segments.some(s=>s.evidence&&s.end_ms>hit.start_ms&&s.start_ms<bodyEnd))continue;
      const {bgm_id,title,start_ms,end_ms,segments,score,needsReview}=describe(hit);
      chosen.alternatives.push({bgm_id,title,start_ms,end_ms,segments,score,uncertain,needsReview});
      if(chosen.alternatives.length>=alternatives)break;
    }
  }
  const hash=timelineHash({phases,crossfade_ms:fade,tracks:mode,query});
  return {format:'bgmhub-stitch-1',duration_ms,crossfade_ms:fade,tracks:mode,clips,joins,
    mix_url:hash?'https://bgm.070077.xyz/'+hash:null,
    uncertain:paths[0].pending>0,needsReview:clips.some(c=>c.needsReview)||joins.some(j=>j.review)};
}
function segmentNotes(s){
  return {ai_note:s.evidence,...(s.risk?{risk:s.risk}:{}),
    ...(s.entry?{entry:s.entry}:{}),...(s.exit?{exit:s.exit}:{}),
    ...(s.feeling?{feeling:s.feeling}:{}),...(s.scene?{scene:s.scene,scene_note:s.scene_note}:{})};
}
function describeClip(api,tracks,h,link){
  const t=tracks.get(h.bgm_id),d=api.describe(h);
  const selected=t.clip_notes?.find(n=>n.start_ms===h.start_ms&&n.end_ms===h.end_ms);
  const pieces=t.segments.flatMap((s,i)=>s.start_ms<h.end_ms&&s.end_ms>h.start_ms?
    [{number:i+1,start_ms:s.start_ms,end_ms:s.end_ms,...segmentNotes(s)}]:[]);
  return {bgm_id:h.bgm_id,title:t.title,start_ms:h.start_ms,end_ms:h.end_ms,url:link(h.bgm_id,h),
    ...(selected?.note?{clip_note:selected.note}:{}),
    ...(selected?.scene_note?{clip_scene:selected.scene_note}:{}),
    score:h.score,uncertain:h.uncertain,needsReview:h.needsReview,stages:h.stages,turns:h.turns,
    joins:h.joins,edge:d.edge,cue:h.cue,total_segments:t.segments.length,segments:pieces};
}
if(typeof module!=='undefined')module.exports={stitch,describeClip,segmentNotes,battleExample,timelineHash};
