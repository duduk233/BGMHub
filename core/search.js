/* BGMHub. All windows are half-open, in integer milliseconds of the indexed audio. */
'use strict';
const BgmCore = (() => {
  const intersection = (p, a, b) => Math.max(0, Math.min(p.end_ms, b) - Math.max(p.start_ms, a));
  const playableEnd=t=>Math.min(t.duration_ms,t.playable_ms??t.duration_ms);
  function assert(ok, why) { if (!ok) throw new Error(why); }
  function onlyKeys(x,allowed){
    assert(x && typeof x==='object' && !Array.isArray(x),'查询格式错误');
    for(const key of Object.keys(x))assert(allowed.includes(key),`当前版本不支持条件：${key}`);
  }

  // R128 M is stored in tenths of a LUFS, indexed by each window's end time.
  function levels(track,a,b) {
    if (!track.loudness || b-a<400) return null;
    const values=track.loudness.slice(Math.max(0,Math.ceil((a+400)/100)-1),Math.floor(b/100))
      .filter(x=>Number.isFinite(x) && x>-1000).sort((x,y)=>x-y);
    const n=values.length;
    return n ? (values[(n-1)>>1]+values[n>>1])/20 : null;
  }

  function edgeLevels(track,a,b) {
    const span=Math.min(Math.floor((b-a)/2),2000);
    return {entry:levels(track,a,a+span),exit:levels(track,b-span,b),span_ms:span};
  }

  function peaks(track) {
    // One candidate per local maximum, suppressing weaker neighbours within 1.5 s.
    const m=track.loudness || [], maxima=[];
    for(let i=3;i<m.length;i++) {
      const x=m[i];
      if(!Number.isFinite(x) || x<=-1000 || x<=(m[i-1]??-Infinity) || x<(m[i+1]??-Infinity)) continue;
      const center=(i+1)*100-200;
      if(center+200>playableEnd(track)) continue;
      maxima.push({at_ms:center,lufs:x/10});
    }
    const kept=[];
    for(const p of maxima.sort((a,b)=>b.lufs-a.lufs||a.at_ms-b.at_ms)) {
      if(!kept.some(other=>Math.abs(p.at_ms-other.at_ms)<1500))kept.push(p);
    }
    return kept.sort((a,b)=>a.at_ms-b.at_ms);
  }

  function prepare(doc,options={}) {
    const idOf=options.idOf??(track=>track.id);
    const validId=options.validId??(id=>typeof id==='string'&&id.length>0&&id===id.trim());
    const tracks=new Map();
    const sourceFields=doc.spec.sourceFields??['category','album'];
    let idType;
    for(const track of doc.tracks??[]){
      const raw=idOf(track),id=String(raw);
      idType??=typeof raw;
      assert((typeof raw==='string'||Number.isSafeInteger(raw))&&typeof raw===idType && validId(id) && !tracks.has(id),`曲目 ID 无效或重复：${id}`);
      tracks.set(id,track);
    }
    const ids = new Map();
    const register=(key,i)=>{
      assert(typeof key==='string'&&key&&(!ids.has(key)||ids.get(key)===i),`标签名或别名冲突：${key}`);
      ids.set(key,i);
    };
    const tags=new Map(doc.spec.tags.map(t=>[t.id,t]));
    const groups=new Map((doc.spec.groups??[]).map(g=>[g.prefix,g]));
    const descriptors=doc.fields.map((id,i)=>{
      register(id,i);register(id.split('.').at(-1),i);
      const prefix=id.split('.').slice(0,-1).join('.');
      const tag=tags.get(id)??groups.get(prefix)??{};
      for(const alias of tag.aliases??[])register(alias,i);
      return {...tag,id,prefix};
    });
    const energy=descriptors.findIndex(t=>t.use==='energy');
    assert(descriptors.filter(t=>t.use==='energy').length<=1,'仅支持一个能量字段');
    const emotional=i=>descriptors[i].emotional??['emotion','atmosphere'].includes(descriptors[i].prefix);
    const timbres=descriptors.flatMap((t,i)=>t.use==='timbre'?[i]:[]);
    const preferenceOnly=new Set(descriptors.flatMap((t,i)=>t.preferenceOnly||['detail','timbre'].includes(t.use)?[i]:[]));
    function resolve(word) {
      assert(ids.has(word), `未登记标签：${word}`);
      return ids.get(word);
    }
    const events=new WeakMap();
    function eventsOf(track) {
      if(!events.has(track)) events.set(track,peaks(track));
      return events.get(track);
    }
    function compile(phases,options={}) {
      assert(options.ranking===undefined || options.ranking==='emotion','未知的排序方式');
      assert(Array.isArray(phases) && phases.length>0, '至少设置一个阶段');
      let offset = 0;
      const steps = phases.map(p=>{
        onlyKeys(p,['ms','must','prefer','exclude','energy']);
        assert(Number.isSafeInteger(p.ms) && p.ms>0,'时长必须为正整数毫秒');
        const step = {offset, ms:p.ms, energy:p.energy ?? null};
        offset += p.ms;
        assert(Number.isSafeInteger(offset),'总时长超出整数范围');
        assert(step.energy===null || ['0','1','2'].includes(step.energy),'能量需要低、中、高三个档位之一');
        assert(step.energy===null || energy>=0,'该曲库没有能量标签');
        const seen = new Set();
        for (const key of ['must','prefer','exclude']) {
          assert(p[key]===undefined || Array.isArray(p[key]),`${key} 需要标签数组`);
          step[key] = (p[key] || []).map(w=>{
            const index = resolve(w);
            assert(index!==energy, '能量请通过能量选项指定');
            assert(key==='prefer' || !preferenceOnly.has(index), `「${w}」仅限偏好排序`);
            assert(!seen.has(index), `阶段内条件重复或冲突：${w}`);
            seen.add(index);
            return index;
          });
        }
        step.words = [...seen];
        if (step.energy!==null) step.words.push(energy);
        return step;
      });
      const cue=options.cue_ms??null, shape=options.shape??'';
      assert(cue===null || Number.isSafeInteger(cue) && cue>=0 && cue<offset,'响度峰的目标时间须落在演出内');
      assert(['','rise','fall','soft','steady'].includes(shape),'未知的响度偏好');
      assert(!shape || offset>=800,'不足 0.8 秒，无法比较首尾两个完整的响度窗');
      const turns=[];
      if(options.ranking==='emotion'){
        for(const step of steps)step.moods=[...step.must,...step.prefer].filter(emotional);
        for(let i=1;i<steps.length;i++){
          const prev=steps[i-1],next=steps[i];
          if(!prev.moods.length||!next.moods.length)continue;
          const fade=prev.moods.filter(w=>!next.moods.includes(w));
          const rise=next.moods.filter(w=>!prev.moods.includes(w));
          if(fade.length||rise.length)turns.push({offset:next.offset,span:Math.min(3000,prev.ms,next.ms),fade,rise});
        }
      }
      return {steps,duration:offset,cue,shape,ranking:options.ranking,turns};
    }

    function coverage(track, a, b, index) {
      const out = {'0':0, '1':0, '2':0, '?':0};
      for (const s of track.segments) {
        if (s.start_ms>=b) break;
        const dt = intersection(s,a,b);
        if (dt) out[s.values[index] ?? '?'] += dt;
      }
      const covered = out['0']+out['1']+out['2']+out['?'];
      assert(covered<=b-a,'段落重叠，无法计算');
      out['?'] += b-a-covered;
      return out;
    }

    const strength=c=>c['2']+.6*c['1'];
    function turnEvidence(track,start,turn){
      const at=start+turn.offset,n=turn.span;
      const changes=[];
      for(const w of [...turn.fade,...turn.rise]){
        const up=turn.rise.includes(w);
        const before=coverage(track,at-n,at,w),after=coverage(track,at,at+n,w);
        const [strong,weak]=up?[after,before]:[before,after];
        // Lower bound: unknown on the supposedly quieter side might be dominant.
        const gain=Math.max(0,strength(strong)-strength(weak)-weak['?'])/n;
        changes.push({field:doc.fields[w],direction:up?'rise':'fade',gain,unknown_ms:before['?']+after['?']});
      }
      return {at_ms:at,span_ms:n,changes,score:changes.reduce((v,c)=>v+c.gain,0)/changes.length};
    }

    // Many possible neighbours share the same window. Cache only within a stitch search.
    function joinWindow(track,a,b,cache){
      const key=cache&&`${a}:${b}`;
      let windows=cache?.get(track);
      if(windows?.has(key))return windows.get(key);
      const active=timbres.filter(w=>{
        const x=coverage(track,a,b,w);
        return x['1']+x['2']>=(b-a)/2;
      });
      const result={level:levels(track,a,b),active};
      if(cache){
        if(!windows)cache.set(track,windows=new Map());
        windows.set(key,result);
      }
      return result;
    }
    function join(left,right,cache){
      const a=left.end_ms,b=right.start_ms;
      const span=Math.min(1000,a-left.start_ms,right.end_ms-b);
      assert(span>0&&a<=playableEnd(left.track)&&b>=0&&left.start_ms>=0&&right.end_ms<=playableEnd(right.track),'接缝越界');
      const x=joinWindow(left.track,a-span,a,cache),y=joinWindow(right.track,b,b+span,cache);
      const from=x.level,to=y.level;
      const delta=from===null||to===null?null:Math.round(10*(to-from))/10;
      const shared=x.active.filter(w=>y.active.includes(w)).map(w=>doc.fields[w]);
      return {span_ms:span,from,to,delta_lu:delta,shared};
    }

    function extraPositive(track,a,b,index) {
      // Public catalogs can retain merged hard-filter windows without raw review records.
      const intervals=(track.filter_windows?.[index]??[]).filter(p=>intersection(p,a,b)>0);
      for(const p of track.repeats || []) {
        if(intersection(p,a,b)>0 && ['1','2'].includes(p.values[index])) intervals.push(p);
      }
      for(const p of track.audit || []) {
        if(intersection(p,a,b)>0 && p.positive.includes(index)) intervals.push(p);
      }
      return intervals;
    }

    // A contradictory vote can justify a manual check; it never increases scored duration.
    function possible(track,a,b,index,c) {
      let ms=c['1']+c['2']+c['?'];
      if(!c['0'])return ms;
      const extra=extraPositive(track,a,b,index).sort((p,q)=>p.start_ms-q.start_ms);
      if(!extra.length)return ms;
      for(const s of track.segments) {
        if(s.values[index]!=='0' || !intersection(s,a,b))continue;
        let left=Math.max(a,s.start_ms);
        const right=Math.min(b,s.end_ms);
        for(const p of extra){
          ms+=Math.max(0,Math.min(right,p.end_ms)-Math.max(left,p.start_ms));
          left=Math.max(left,p.end_ms);
          if(left>=right)break;
        }
      }
      return ms;
    }

    // At each change of which spans touch a window edge, coverage is piecewise linear.
    // Include hard coverage crossings too: the feasible set may lie between two edges.
    function starts(track,q) {
      const last = playableEnd(track)-q.duration;
      if (last<0) return [];
      const positions = new Set([0,last]);
      const offsets = [0,...q.steps.map(p=>p.offset+p.ms)];
      for(const turn of q.turns)offsets.push(turn.offset-turn.span,turn.offset+turn.span);
      // Historic judgements and repeated spans may affect a hard filter only. They must
      // not silently propose additional starts for an unrelated preference-only query.
      const hard=new Set(q.steps.flatMap(p=>[...p.must,...p.exclude]));
      const intervals = [...track.segments];
      for(const w of hard) intervals.push(...extraPositive(track,0,playableEnd(track),w));
      for (const part of intervals) for (const t of [part.start_ms,part.end_ms]) {
        for (const offset of offsets) if (t>=offset && t-offset<=last) positions.add(t-offset);
      }
      if(q.cue!==null || q.shape){
        const aims=q.cue!==null ? [q.cue] : [0,Math.floor(q.duration/2),q.duration];
        for(const p of eventsOf(track))for(const offset of aims){
          const at=p.at_ms-offset;
          if(at>=0 && at<=last)positions.add(at);
        }
      }
      const edges = [...positions].sort((a,b)=>a-b);
      for (const step of q.steps) for (const w of step.must) {
        let prev;
        const lastValues=[];
        for (const s of edges) {
          const a = s+step.offset;
          const c = coverage(track,a,a+step.ms,w);
          const bounds=[c['1']+c['2'],possible(track,a,a+step.ms,w,c)];
          for(const [i,bound] of bounds.entries()){
            const value=5*bound-4*step.ms, prevValue=lastValues[i];
            if(value*prevValue<0){
              const at=prev+(s-prev)*(-prevValue)/(value-prevValue);
              positions.add(Math.floor(at));positions.add(Math.ceil(at));
            }
            lastValues[i]=value;
          }
          prev=s;
        }
      }
      return [...positions].sort((a,b)=>a-b);
    }

    function evaluate(track,start,q,rejected) {
      assert(Number.isSafeInteger(start) && start>=0 && start+q.duration<=playableEnd(track),'超出本地曲目时长');
      const stages = [];
      let sum = 0, needsReview = false, uncertain=false;
      const reject=why=>{if(rejected)rejected[why]=(rejected[why]||0)+1;return null};
      if(track.unmapped?.some(p=>intersection(p,start,start+q.duration)>0))return reject('区间含未对齐音频，请调整起点或时长');
      for (const step of q.steps) {
        const a = start+step.offset, b = a+step.ms;
        const values = {}, contributions = [], pending=[], checks={};
        for (const w of step.words) {
          const c = coverage(track,a,b,w);
          values[doc.fields[w]]=c;
          if (step.exclude.includes(w)) {
            if (c['1']+c['2']>0 || extraPositive(track,a,b,w).length) return reject('排除项出现：'+doc.fields[w].split('.').at(-1));
            checks[doc.fields[w]]={mode:'exclude',status:'needs_review',primary_absent_ms:c['0'],unknown_ms:c['?']};
            needsReview = true;
            continue;
          }
          if (step.must.includes(w)) {
            const observed=c['1']+c['2'], ceiling=possible(track,a,b,w,c), target=Math.ceil(step.ms*4/5);
            if (observed<target) {
              if(ceiling<target) return reject('覆盖不足：'+doc.fields[w].split('.').at(-1));
              uncertain=true;pending.push(doc.fields[w]);
            }
            checks[doc.fields[w]]={mode:'must',status:observed<target?'pending':'primary_met',target_ms:target,
              primary_positive_ms:observed,unknown_ms:c['?'],contrary_positive_ms:ceiling-observed-c['?'],possible_ms:ceiling};
            needsReview = true;
          }
          // Ranking rewards time with a discernible signal and gives dominant passages more weight.
          contributions.push(w===energy ? c[step.energy]/step.ms : strength(c)/step.ms);
        }
        if (contributions.length){
          const base=contributions.reduce((a,b)=>a+b,0)/contributions.length;
          if(step.moods?.length){
            const mood=step.moods.reduce((v,w)=>v+strength(values[doc.fields[w]])/step.ms,0)/step.moods.length;
            sum+=(2*mood+base)/3;
          }else sum+=base;
        }
        stages.push({start_ms:a,end_ms:b,values,pending,checks});
      }
      const end = start+q.duration;
      const options=[];
      let cue=null,edge=null;
      if(q.cue!==null){
        let best=-1;
        for(const p of eventsOf(track)){
          if(p.at_ms<start+200 || p.at_ms+200>end)continue;
          const error=p.at_ms-start-q.cue;
          if(Math.abs(error)>1000)continue;
          const value=(1-Math.abs(error)/1000)*.7+.3*Math.min(1,Math.max(0,(p.lufs+40)/40));
          if(value>best){best=value;cue={...p,offset_ms:p.at_ms-start,error_ms:error}}
        }
        options.push(Math.max(0,best));
      }
      if(q.shape){
        edge=edgeLevels(track,start,end);
        const {entry,exit}=edge;
        let value=0;
        if(entry!==null && exit!==null){
          const delta=exit-entry;
          value=({rise:delta/12,fall:-delta/12,soft:(-entry-8)/24,steady:1-Math.abs(delta)/8})[q.shape];
        }
        options.push(Math.min(1,Math.max(0,value)));
      }
      const turns=q.turns.map(turn=>turnEvidence(track,start,turn));
      const weight=q.ranking==='emotion' && q.steps.some(s=>s.moods.length) ? 0.5 : 1;
      const subtotal=sum+weight*options.reduce((a,b)=>a+b,0);
      const score=(subtotal+turns.reduce((v,t)=>v+t.score,0))/(q.steps.length+weight*options.length+turns.length);
      return {id:idOf(track),start_ms:start,end_ms:end,stages,score,edge,cue,uncertain,
              ...(q.ranking==='emotion'?{turns}:{}),
              needsReview, timebase:'local_audio'};
    }

    function explain(request) {
      onlyKeys(request,['phases','source','query','shape','cue_ms','limit','perTrack','at_ms','ranking']);
      if(request.source!==undefined)onlyKeys(request.source,sourceFields);
      assert(request.query===undefined || typeof request.query==='string','曲目、ID 或专辑需要文本');
      const q = compile(request.phases,request);
      const query = (request.query || '').trim(),keyword=query.toLowerCase();
      const at=request.at_ms??null;
      if(at!==null){
        assert(Number.isSafeInteger(at)&&at>=0&&Number.isSafeInteger(at+q.duration),'指定起点须为非负整数毫秒，且不能超出整数范围');
        assert(validId(query),'指定起点时请在曲目框中填写完整的 ID');
      }
      const limit = request.limit ?? 20;
      assert(Number.isInteger(limit) && limit>0, '返回数量必须为正整数');
      assert(Number.isInteger(request.perTrack??1) && (request.perTrack??1)>0,'同曲数量必须为正整数');
      const result = [], rejected={};
      let matching=0,tooShort=0;
      const order=(a,b)=>a===b?0:a<b?-1:1;
      const compare = (a,b)=>Number(a.uncertain)-Number(b.uncertain) || b.score-a.score || order(a.id,b.id) || a.start_ms-b.start_ms;
      for (const [id,track] of tracks) {
        if (at!==null ? id!==query : keyword && ![id,track.title,track.source?.album].join(' ').toLowerCase().includes(keyword)) continue;
        if (Object.entries(request.source||{}).some(([w,v])=>!v || track.source?.[w]!==v)) continue;
        matching++;
        if(playableEnd(track)<(at??0)+q.duration){tooShort++;continue}
        const hits = [];
        for (const s of at===null ? starts(track,q) : [at]) {
          const hit = evaluate(track,s,q,rejected);
          if (hit) hits.push(hit);
        }
        hits.sort(compare);
        const picked = [];
        for (const h of hits) {
          if (picked.some(x=>Math.abs(h.start_ms-x.start_ms)*4<=q.duration)) continue;
          picked.push(h);
          if (picked.length>=(request.perTrack ?? 1)) break;
        }
        result.push(...picked);
      }
      result.sort(compare);
      const hits=result.slice(0,limit);
      if(q.ranking==='emotion')for(const h of hits){
        const track=tracks.get(String(h.id));
        h.joins=h.stages.slice(1).map((s,i)=>({at_ms:s.start_ms,
          ...join({track,...h.stages[i]},{track,...s})}));
      }
      const tied=(a,b)=>a.uncertain===b.uncertain && a.score===b.score;
      const ranking={candidates:result.length,top_tied:0,last_tied:0,tied_outside_limit:0};
      for(const [i,h] of result.entries()){
        if(tied(h,hits[0]))ranking.top_tied++;
        if(tied(h,hits.at(-1))){
          ranking.last_tied++;
          if(i>=limit)ranking.tied_outside_limit++;
        }
      }
      return {hits,matching,tooShort,rejected,ranking};
    }
    function describe(hit) {
      const track=tracks.get(String(hit.id));
      const a=hit.start_ms,b=hit.end_ms;
      const overlap=s=>intersection(s,a,b)>0;
      const rows=parts=>(parts||[]).filter(overlap).map(s=>({
        task:s.task,segment:s.segment,start_ms:Math.max(a,s.start_ms),end_ms:Math.min(b,s.end_ms),
        original_start_ms:s.start_ms,original_end_ms:s.end_ms,boundary:s.boundary,evidence:s.evidence,
        values:Object.fromEntries(doc.fields.map((key,i)=>[key,s.values[i]]))
      }));
      const prior=(track.audit||[]).filter(overlap).map(p=>({
        clip:p.clip,protocol:p.protocol,start_ms:Math.max(a,p.start_ms),end_ms:Math.min(b,p.end_ms),
        original_start_ms:p.start_ms,original_end_ms:p.end_ms,positive:p.positive.map(i=>doc.fields[i])
      }));
      // Keep a check on a second listener separate from the first-pass coverage and score.
      const primary=rows(track.segments),repeats=rows(track.repeats),paired_differences=[];
      for(const [phase,stage] of hit.stages.entries())for(const p of primary)for(const r of repeats){
        const start_ms=Math.max(stage.start_ms,p.start_ms,r.start_ms),end_ms=Math.min(stage.end_ms,p.end_ms,r.end_ms);
        if(start_ms>=end_ms)continue;
        for(const field of Object.keys(stage.values)){
          const x=p.values[field],y=r.values[field];
          const kind=x==='?'||y==='?'?'unknown':field===doc.fields[energy]?(x!==y?'energy':null):
            (x==='0')!==(y==='0')?'presence':null;
          if(kind)paired_differences.push({phase,field,kind,start_ms,end_ms,primary:x,repeat:y,
            primary_task:p.task,primary_segment:p.segment,repeat_task:r.task,repeat_segment:r.segment});
        }
      }
      return {...hit,title:track.title,sha256:track.sha256,source:track.source,prior,
        edge:hit.edge??edgeLevels(track,a,b),segments:primary,repeats,paired_differences,
        disputes:(options.disputes?.(track)??track.disputes??[]).filter(overlap),
        human_validated:false,cut_verified:false};
    }
    const find=request=>explain(request).hits;
    return {resolve,compile,coverage,starts,evaluate,find,explain,describe,join,idOf,validId,
      descriptors,energyField:doc.fields[energy],preferenceOnly,emotional,sourceFields};
  }
  return {prepare,intersection,levels,edgeLevels,peaks};
})();
if (typeof module!=='undefined') module.exports = BgmCore;
