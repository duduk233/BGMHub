'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const {tmpdir}=require('node:os');
const {spawnSync}=require('node:child_process');
const {createService}=require('../integrations/miliastra.js');
const {render,validatePlan}=require('../integrations/render.js');
const {prepareStitch,describeClip}=require('../integrations/stitch.js');
const {prepare}=require('../libraries/miliastra/adapter.js');

function fixture(){
  const doc=structuredClone(require('../examples/library.json'));
  doc.tracks.forEach((t,i)=>{
    t.bgm_id=100+i;t.loudness=Array(Math.ceil(t.duration_ms/100)).fill(-180-i*80);
  });
  return doc;
}
const run=createService(fixture);
const phases=[{ms:10000,prefer:['紧张'],bgm_id:100,at_ms:3000},{ms:8000,prefer:['平静'],bgm_id:101,at_ms:9000}];
const planFor=ms=>run('bgmhub_stitch',{phases,crossfade_ms:ms});

test('browser stitch preserves native string IDs, version constraints and the library URL',()=>{
  const doc=structuredClone(require('../examples/library.json'));
  doc.spec.sourceFields=['version'];
  doc.tracks.forEach((t,i)=>{t.source={version:'1.'+i}});
  const api=require('../core/search.js').prepare(doc);
  const byId=new Map(doc.tracks.map(t=>[t.id,t]));
  const base='https://example.test/album/';
  const planFor=args=>prepareStitch(api,byId,args,
    (h,stages)=>describeClip(api,byId,h,id=>base+'#clip='+id,stages),base)();
  const query={phases:[{ms:5000,prefer:['紧张']},{ms:3000,prefer:['平静']}],crossfade_ms:300};
  const plan=planFor(query);
  assert.notEqual(plan.clips[0].bgm_id,plan.clips[1].bgm_id);
  assert.ok(plan.clips.every(c=>byId.has(c.bgm_id)&&c.url===base+'#clip='+c.bgm_id));
  assert.ok(plan.mix_url.startsWith(base+'#mix='));
  const same=planFor({...query,tracks:'any',version:'1.0'});
  assert.deepEqual(same.clips.map(c=>c.bgm_id),['cue-A','cue-A']);
  const restored=JSON.parse(decodeURIComponent(same.mix_url.split('#mix=')[1]));
  assert.equal(restored.version,'1.0');
  assert.deepEqual(planFor(restored).clips,same.clips);
  assert.throws(()=>planFor({...query,phases:[{ms:5000,bgm_id:'not-in-catalog'},query.phases[1]]}),/未找到曲目/);
});

test('reasons use the scored phase, distinguish context from exact notes, and omit outgoing handles',async()=>{
  const doc=fixture(),t=doc.tracks[0];
  Object.assign(t.segments[1],{feeling:'紧张',risk:'对白需复听',scene:'潜行'});
  Object.assign(t.segments[2],{feeling:'释然',risk:'尾音提示'});
  const call=createService(()=>doc);
  const plan=await call('bgmhub_stitch',{phases,crossfade_ms:800});
  const [r]=plan.clips[0].reasons;
  assert.equal(plan.clips[0].reasons.length,1);
  assert.deepEqual([r.start_ms,r.end_ms,r.scope,r.segment,r.feeling,r.scene],[3000,13000,'segment',2,'紧张','潜行']);
  assert.deepEqual(r.risks,['对白需复听']);
  assert.deepEqual(r.matched,[{word:'紧张',ms:10000,lead_ms:10000}]);
  t.clip_notes=[{start_ms:3000,end_ms:13000,note:'本段听感'}];
  const {candidates}=await call('bgmhub_search',{phases:require('../examples/query.json').phases});
  const [a,b]=candidates[0].reasons;
  assert.equal(a.scope,'clip');assert.equal(a.note,'本段听感');
  assert.equal(b.feeling,'释然');
  assert.equal(candidates[2].reasons[0].scope,'unknown');
  assert.ok(candidates[2].reasons[0].review.includes('紧张覆盖待判'));
});

test('documented request generates a renderable timeline; CLI rejects overwrite before network access',async()=>{
  const plan=await run('bgmhub_stitch',require('../examples/stitch.json'));
  validatePlan(plan);
  assert.equal(plan.duration_ms,18000);
  const existing=require.resolve('../examples/stitch.json');
  const r=spawnSync(process.execPath,[require.resolve('../integrations/mcp.js'),'plan',existing,existing],
    {encoding:'utf8',env:{...process.env,BGMHUB_INDEX:'missing-index.json'}});
  assert.equal(r.status,1);assert.match(r.stderr,/已存在/);
});

test('timeline, source handles and seam diagnostics preserve requested cut times',async()=>{
  for(const fade of [0,600,2000]){
    const plan=await planFor(fade);
    validatePlan(plan);
    assert.equal(plan.duration_ms,18000);
    assert.deepEqual(plan.clips.map(c=>[c.bgm_id,c.start_ms,c.end_ms,c.timeline_start_ms,c.timeline_end_ms]),
      [[100,3000,13000+fade,0,10000],[101,9000,17000,10000,18000]]);
    assert.equal(plan.joins[0].at_ms,10000);
    assert.equal(plan.joins[0].delta_lu,-8);
    assert.deepEqual(plan.joins[0].suggestion,{lower_clip:1,by_db:4});
    assert.equal(plan.clips[0].url,`https://bgm.070077.xyz/#clip=100,3000,${13000+fade}`);
    assert.deepEqual(JSON.parse(decodeURIComponent(plan.mix_url.split('#mix=')[1])),{phases,crossfade_ms:fade});
  }
});

test('phrase observations require matching source edges and do not imply a joint listen',async()=>{
  const doc=fixture(),[a,b]=doc.tracks;
  a.segments[1].exit='鼓声落定';
  b.segments[1].entry='弦音托起';
  for(const t of [a,b])for(const s of t.segments)Object.assign(s,{feeling:'警觉',evidence:'低音牵着短弦'});
  const call=createService(()=>doc);
  const plan=await call('bgmhub_stitch',{phases});
  assert.deepEqual(plan.joins[0].phrase_edges,{outgoing:'鼓声落定',incoming:'弦音托起'});
  assert.equal(plan.joins[0].listening,undefined);
  assert.deepEqual(plan.joins[0].segment_context.outgoing.map(s=>s.start_ms),[3000]);
  assert.deepEqual(plan.joins[0].segment_context.incoming.map(s=>s.start_ms),[9000]);
  const fade=await call('bgmhub_stitch',{phases,crossfade_ms:800});
  assert.deepEqual(fade.joins[0].phrase_edges,{outgoing:null,incoming:'弦音托起'});
  assert.deepEqual(fade.joins[0].segment_context.outgoing.map(s=>s.start_ms),[13000]);
  const overlap=await call('bgmhub_stitch',{phases:[{...phases[0],at_ms:2700},phases[1]],crossfade_ms:800});
  assert.deepEqual(overlap.joins[0].segment_context.outgoing.map(s=>s.start_ms),[3000,13000]);
  const moved=await call('bgmhub_stitch',{phases:[phases[0],{...phases[1],at_ms:9100}],crossfade_ms:800});
  assert.equal(moved.joins[0].phrase_edges,undefined);
  assert.equal(moved.clips[1].segments[0].entry,'弦音托起');
});

test('listening notes follow exact clips and transition windows, never the nearest segment',async()=>{
  const doc=fixture(),[a,b]=doc.tracks;
  a.clip_notes=[{start_ms:3000,end_ms:13800,note:'长号渐强',scene_note:'随号声推开城门'}];
  a.arc='由紧张转向开阔';
  Object.assign(a.segments[1],{feeling:'振奋',scene:'登场',scene_note:'门外的队伍踏上石阶'});
  a.segments[1].risk='疑似齐喊';
  a.transition_notes=[{side:'out',start_ms:13000,end_ms:13800,before:'急弦',during:'齐收',after:'轻拨',
    pairs:[{from_start_ms:3000,to_id:101,to_ms:9000,to_end_ms:17000,note:'号声刚收，低鼓接上'}]}];
  b.transition_notes=[{side:'in',start_ms:9000,end_ms:9800,before:'长音',during:'低鼓',after:'笛声'}];
  const call=createService(()=>doc);
  const mix=(steps=phases,fade=800)=>call('bgmhub_stitch',{phases:steps,crossfade_ms:fade});
  const plan=await mix();
  assert.equal(plan.clips[0].clip_note,'长号渐强');
  assert.equal(plan.clips[0].clip_scene,'随号声推开城门');
  const song=await call('bgmhub_segments',{bgm_id:100});
  assert.equal(song.arc,'由紧张转向开阔');
  assert.equal(song.segments[1].feeling,'振奋');
  assert.equal(plan.clips[0].segments.find(s=>s.number===2).scene_note,'门外的队伍踏上石阶');
  assert.equal(plan.clips[0].segments.find(s=>s.number===2).risk,'疑似齐喊');
  assert.equal(plan.joins[0].listening.note,'号声刚收，低鼓接上');
  assert.equal(plan.joins[0].listening.incoming.during,'低鼓');
  const moved=await mix([phases[0],{...phases[1],at_ms:9100}]);
  assert.equal(moved.joins[0].listening.note,null);
  assert.equal(moved.joins[0].listening.incoming,null);
  assert.equal(moved.joins[0].listening.outgoing.during,'齐收');
  const shorter=await mix(phases,600);
  assert.equal(shorter.clips[0].clip_note,undefined);
  assert.equal(shorter.clips[0].clip_scene,undefined);
  assert.equal(shorter.joins[0].listening,undefined);
  const switched=await mix([phases[0],{...phases[1],bgm_id:102,at_ms:0,ms:3000}]);
  assert.equal(switched.joins[0].listening.note,null);
});

test('automatic search considers the next cut, retains unknowns, and enforces explicit constraints',async()=>{
  const same=[phases[0],{...phases[1],bgm_id:100,at_ms:13000}];
  await assert.rejects(run('bgmhub_stitch',{phases:same}),/相邻换曲/);
  const any=await run('bgmhub_stitch',{phases:same,tracks:'any'});
  assert.equal(any.clips[1].bgm_id,100);
  assert.deepEqual(any.joins[0].shared,['timbre.弓弦群']);
  const auto=await run('bgmhub_stitch',{phases:[{ms:8000,prefer:['紧张']},same[1]]});
  assert.equal(auto.clips[0].bgm_id,101);
  const pending=await run('bgmhub_stitch',{phases:[{bgm_id:102,ms:3000,must:['紧张']},phases[1]]});
  assert.equal(pending.uncertain,true);
  assert.equal(pending.clips[0].phase_match.values['emotion.紧张']['?'],3000);
  const short=await run('bgmhub_stitch',{phases,crossfade_ms:200});
  assert.equal(short.joins[0].delta_lu,null);
  assert.equal(short.joins[0].review,true);
  for(const q of [{phases:[phases[0]]},{phases,tracks:'unknown'},{phases,crossfade_ms:5001},
    {phases:[{ms:5},phases[1]],crossfade_ms:6},{phases:[{at_ms:2000,ms:3000},phases[1]]},
    {phases:[{bgm_id:999,ms:3000},phases[1]]},{phases:[{...phases[0],at_ms:14001},phases[1]]},
    {phases:[{...phases[0],exclude:['平静']},phases[1]],crossfade_ms:500},
    {phases:[{...phases[0],ms:5000,at_ms:15000},phases[1]],crossfade_ms:5000}])
    await assert.rejects(run('bgmhub_stitch',q));
});

test('crossfade handles cannot dilute a must or violate the incoming exclusion',async()=>{
  const first={...phases[0],must:['紧张'],prefer:[]};
  const plan=await run('bgmhub_stitch',{phases:[first,phases[1]],crossfade_ms:3000});
  assert.equal(plan.clips[0].score,1);
  assert.equal(plan.clips[0].phase_match.end_ms,13000);
  await assert.rejects(run('bgmhub_stitch',{phases:[first,{bgm_id:101,at_ms:0,ms:4000,exclude:['平静']}],
    crossfade_ms:600}),/第 1 段/);
  await assert.rejects(run('bgmhub_stitch',{phases:[{ms:600000},{ms:1}]}),/10 分钟/);
});

test('review exposes annotated substitutes without changing the main plan, pins or links',async()=>{
  const doc=fixture();
  for(let i=0;i<3;i++)doc.tracks.push({...structuredClone(doc.tracks[0]),bgm_id:103+i});
  const call=createService(()=>doc);
  const query={phases:[{ms:10000,must:['紧张']},phases[1]],crossfade_ms:600};
  const original=await call('bgmhub_stitch',query);
  const plan=await call('bgmhub_stitch',{...query,alternatives:2});
  assert.deepEqual({...plan,clips:plan.clips.map(({alternatives,...c})=>c)},original);
  assert.deepEqual(plan.clips[1].alternatives,[]);
  const options=plan.clips[0].alternatives;
  assert.equal(options.length,2);
  for(const alt of options){
    assert.deepEqual(alt.reasons,plan.clips[0].reasons);
    assert.ok(!plan.clips.some(c=>c.bgm_id===alt.bgm_id));
    assert.equal(alt.end_ms-alt.start_ms,10600);
    assert.equal(alt.segments[0].ai_note,doc.tracks[0].segments[1].evidence);
    assert.equal(alt.segments[1].start_ms,alt.start_ms+10000);
  }
  const revised={...query,phases:[{...query.phases[0],bgm_id:options[0].bgm_id,at_ms:options[0].start_ms},phases[1]]};
  const final=await call('bgmhub_stitch',revised);
  assert.equal(final.clips[0].bgm_id,options[0].bgm_id);
  assert.notEqual(final.mix_url,original.mix_url);
  assert.deepEqual(JSON.parse(decodeURIComponent(final.mix_url.split('#mix=')[1])),revised);
  validatePlan(final);
  for(const alternatives of [-1,3,1.5,'2'])await assert.rejects(call('bgmhub_stitch',{...query,alternatives}),/alternatives/);
  const sparse=await run('bgmhub_stitch',{...require('../examples/stitch.json'),alternatives:2});
  assert.ok(sparse.clips.every(c=>!c.alternatives.length));
});

test('compare three mixes, swap one candidate, recheck joins and reproduce the shared choice',async()=>{
  const doc=fixture();
  for(let i=0;i<9;i++){
    const t=structuredClone(doc.tracks[0]);
    t.bgm_id=103+i;t.loudness.fill(-130-20*i);
    doc.tracks.push(t);
  }
  const tracks=new Map(doc.tracks.map(t=>[t.bgm_id,t])),api=prepare(doc);
  const args={phases:[phases[0],{ms:7000,must:['紧张']},{ms:6000,prefer:['平静']}],crossfade_ms:600,alternatives:5};
  const choose=prepareStitch(api,tracks,args,(h,s)=>describeClip(api,tracks,h,()=>'',s));
  const a=choose(),b=choose({avoid:[a]}),c=choose({avoid:[a,b]});
  const call=createService(()=>doc);
  const ids=p=>p.clips.map(x=>[x.bgm_id,x.start_ms,x.end_ms]);
  assert.deepEqual(ids(a),ids(await call('bgmhub_stitch',{...args,alternatives:2})));
  assert.equal(new Set([a,b,c].map(p=>p.clips[1].bgm_id)).size,3);
  for(const plan of [a,b,c]){
    validatePlan(plan);
    assert.deepEqual(ids(plan)[0],[100,3000,13600]);
    assert.deepEqual(plan.clips[0].alternatives,[]);
    assert.equal(plan.clips[1].alternatives.length,5);
    assert.notEqual(plan.clips[1].bgm_id,plan.clips[2].bgm_id);
    assert.equal(plan.uncertain,false);
  }
  const fixed=b.clips.slice();fixed[1]=b.clips[1].alternatives[0];
  const custom=choose({fixed});
  assert.deepEqual(ids(custom),ids({clips:fixed}));
  const query=JSON.parse(decodeURIComponent(custom.mix_url.split('#mix=')[1]));
  const replay=await call('bgmhub_stitch',query);
  assert.deepEqual(ids(custom),ids(replay));
  assert.deepEqual(custom.joins,replay.joins);
  assert.equal(query.crossfade_ms,600);
  assert.deepEqual(query.phases[1].must,['紧张']);
});

test('render rejects inconsistent timelines, arbitrary file names and missing sources',async t=>{
  const folder=fs.mkdtempSync(path.join(tmpdir(),'bgmhub-test-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const plan=await planFor(600),dest=path.join(folder,'out.wav');
  assert.throws(()=>render(plan,folder,dest),/100/);
  assert.throws(()=>validatePlan({...plan,duration_ms:19000}));
  for(const change of [{start_ms:-1},{end_ms:13000},{timeline_end_ms:10001},{bgm_id:'../100'}]){
    const copy=structuredClone(plan);Object.assign(copy.clips[0],change);
    assert.throws(()=>validatePlan(copy));
  }
  assert.equal(fs.existsSync(dest),false);
});

// Blank PCM buffers exercise trimming and container lengths without musical material.
function silentWav(ms){
  const bytes=ms*96,b=Buffer.alloc(44+bytes);
  b.write('RIFF');b.writeUInt32LE(bytes+36,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(96000,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(bytes,40);
  return b;
}
test('FFmpeg CLI: exact PCM frame count, no overwrites or padding of short files',{
  skip:spawnSync('ffmpeg',['-version']).status!==0
},async t=>{
  const dir=fs.mkdtempSync(path.join(tmpdir(),'bgmhub render '));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const id of [100,101])fs.writeFileSync(path.join(dir,id+'.wav'),silentWav(18000));
  for(const fade of [0,600]){
    const plan=await planFor(fade),file=path.join(dir,'plan.json'),out=path.join(dir,fade+'.wav');
    fs.writeFileSync(file,JSON.stringify(plan));
    const r=spawnSync(process.execPath,[require.resolve('../integrations/mcp.js'),'render',file,dir,out]);
    assert.equal(r.status,0,String(r.stderr));
    assert.equal(fs.statSync(out).size,44+18000*48*4);
    assert.throws(()=>render(plan,dir,out),/已存在/);
  }
  fs.writeFileSync(path.join(dir,'101.wav'),silentWav(12000));
  const plan=await planFor(600),out=path.join(dir,'short.wav');
  assert.throws(()=>render(plan,dir,out),/不足|失败/);
  assert.equal(fs.existsSync(out),false);
});
