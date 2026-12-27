'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {spawnSync}=require('node:child_process');
const {runInNewContext}=require('node:vm');
const {dispatch}=require('../integrations/mcp.js');
const {run}=require('../integrations/cli.js');
const {battleExample,timelineHash}=require('../integrations/stitch.js');
const {createService,decode,tools}=require('../integrations/miliastra.js');

function example(){
  const doc=structuredClone(require('../examples/library.json'));
  doc.tracks.forEach((t,i)=>{t.bgm_id=100+i});
  return doc;
}

test('standalone CLI shares native tool results and brief retains timeline links and evidence flags',async()=>{
  const call=createService(example);
  const cli=async(...args)=>{
    const lines=[];await run(args,call,line=>lines.push(line));assert.equal(lines.length,1);
    return JSON.parse(lines[0]);
  };
  assert.equal((await cli('schema')).tracks,3);
  assert.equal((await cli('segments','100')).segments.length,3);
  const path=require.resolve('../examples/stitch.json');
  const doc=require(path);
  const full=await cli('stitch',path);
  assert.deepEqual(full,JSON.parse(JSON.stringify(await call('bgmhub_stitch',doc))));
  const short=await cli('stitch',path,'--brief');
  assert.equal(short.mix_url,full.mix_url);
  assert.deepEqual(short.clips[0].segments,full.clips[0].segments.map(x=>x.number));
  assert.deepEqual(short.clips[0].notes,full.clips[0].segments);
  assert.ok(short.clips[0].notes[0].ai_note);
  assert.equal(short.clips[0].uncertain,full.clips[0].uncertain);
  assert.deepEqual(short.joins,full.joins);
  const search=await cli('search',require.resolve('../examples/query.json'),'--brief');
  assert.equal(search.candidates[0].bgm_id,100);
  assert.ok(search.candidates[0].notes[0].ai_note);
  assert.deepEqual(search.candidates[2].notes,[]);
  assert.equal(search.candidates[2].uncertain,true);
  for(const bad of [['segments','0'],['search'],['schema','extra'],['stitch',path,'--bogus']])
    await assert.rejects(cli(...bad),/命令或参数/);
});

test('CLI accepts UTF-8 stdin and returns validation errors before reading the catalog',()=>{
  const cmd=require.resolve('../integrations/mcp.js');
  for(const [input,reason] of [['{',/UTF-8 JSON/],['\uFEFF{"phases":[]}',/phases/],['{"scene":21}',/本地索引/]]){
    const r=spawnSync(process.execPath,[cmd,'search','-'],{encoding:'utf8',input,env:{...process.env,BGMHUB_INDEX:'missing-index.json'}});
    assert.equal(r.status,1);assert.equal(r.stdout,'');assert.match(r.stderr,reason);
  }
});

test('links encode only editable conditions; preserve zero starts and explicit same-track cuts',()=>{
  const args={tracks:'any',crossfade_ms:633,phases:[{ms:2345,bgm_id:101,at_ms:0},{ms:2000,bgm_id:101}]};
  assert.deepEqual(JSON.parse(decodeURIComponent(timelineHash({...args,localFile:'private'}).slice(5))),args);
  assert.equal(timelineHash(battleExample),'#mix=rescue');
});

test('one catalog load, cue bounds, full segment times and no leaking raw rows',async()=>{
  let calls=0;
  const run=createService(async()=>{calls++;return example()});
  const [s,h,t]=await Promise.all([run('bgmhub_schema'),run('bgmhub_search',{phases:require('../examples/query.json').phases}),
    run('bgmhub_segments',{bgm_id:100})]);
  assert.equal(calls,1);
  assert.equal(s.scenes.length,21);
  assert.equal(t.segments.length,3);
  assert.equal(t.segments[2].end_ms,24000);
  assert.equal(h.candidates[0].url,'https://bgm.070077.xyz/#clip=100,3000,21000');
  assert.deepEqual(h.candidates[0].segments.map(x=>x.number),[2,3]);
  assert.equal(h.candidates[2].uncertain,true);
  assert.ok(!JSON.stringify(h).includes('source_file'));
});

test('validate requests before I/O; errors do not silently broaden a search or poison the cache',async()=>{
  let attempts=0;
  const run=createService(async()=>{if(!attempts++)throw Error('unavailable');return example()});
  for(const args of [{},{scene:1,phases:[{ms:1}]},{url:'https://example.org'},{scene:0},{phases:[]},{phases:[{ms:0}]},{scene:3,limit:20}])
    await assert.rejects(run('bgmhub_search',args));
  assert.equal(attempts,0);
  await assert.rejects(run('bgmhub_schema'),/unavailable/);
  await assert.rejects(run('bgmhub_search',{phases:[{ms:1000,must:['弓弦群']}]}),/仅限偏好/);
  assert.equal(attempts,2);
  assert.throws(()=>decode(Buffer.from('{}')),/校验失败/);
});

test('segment links never exceed the playable end when annotations round up',async()=>{
  const doc=example();
  doc.tracks[0].playable_ms=23999;
  const track=await createService(()=>doc)('bgmhub_segments',{bgm_id:100});
  assert.equal(track.segments.at(-1).end_ms,23999);
  assert.ok(track.segments.at(-1).url.endsWith(',23999'));
  assert.equal(doc.tracks[0].segments.at(-1).end_ms,24000);
});

test('MCP stdio framing and tools/call error contract',async()=>{
  const requests=[{id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},
    {method:'notifications/initialized'},{id:2,method:'tools/list'},{id:3,method:'ping'}];
  const input=requests.map(x=>JSON.stringify({jsonrpc:'2.0',...x})).join('\n')+'\n';
  const result=spawnSync(process.execPath,[require.resolve('../integrations/mcp.js')],{input,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const output=result.stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line));
  assert.deepEqual(output.map(x=>x.id),[1,2,3]);
  assert.equal(output[0].result.protocolVersion,'2025-06-18');
  assert.match(output[0].result.instructions,/ai_note/);
  assert.deepEqual(output[1].result.tools,tools);
  const call=createService(example);
  const query=args=>dispatch({jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'bgmhub_segments',arguments:args}},call);
  assert.equal((await query({bgm_id:999})).result.isError,true);
  assert.equal(JSON.parse((await query({bgm_id:100})).result.content[0].text).segments.length,3);
});

test('DSH skill registration and version come from the distributed package',async()=>{
  const skill=await import('../integrations/skill.mjs');
  let data;
  skill.apply({skills:{register:x=>{data=x}}});
  assert.equal(data.name,'bgmhub-miliastra');
  for(const t of tools)assert.ok(data.content.includes(t.name));
  assert.match(data.description,/多阶段默认用 bgmhub_stitch/);
  assert.match(data.content,/多个剧情阶段默认用 `bgmhub_stitch`/);
  const {instructions}=await createService(example)('bgmhub_schema');
  assert.match(instructions,/多个剧情阶段默认用 bgmhub_stitch/);
  for(const text of [instructions,data.content,tools.find(t=>t.name==='bgmhub_stitch').description]){
    for(const field of ['ai_note','alternatives','at_ms','mix_url'])assert.ok(text.includes(field),field);
  }
  assert.match(data.content,/交集/);assert.match(data.content,/尾音/);
  assert.match(tools.find(t=>t.name==='bgmhub_search').description,/默认用 bgmhub_stitch/);
  const query=JSON.parse(data.content.match(/```json\s+([\s\S]*?)```/)[1]);
  assert.deepEqual(query,{...battleExample,alternatives:2});
  for(const command of ['schema','search','segments','stitch'])assert.ok(data.content.includes(`@${require('../package.json').version} ${command}`));
  assert.deepEqual(query.phases.map(p=>p.ms),[15000,10000,15000,10000]);
  assert.equal(query.phases[2].energy,'2');
  assert.equal(require('../package.json').version,readFileSync(require.resolve('../VERSION'),'utf8').trim());
});

test('DSH cards: no autoplay, exact clip start, one active player, release at end',async()=>{
  const rows={},players=[];
  const react={
    createElement:(type,props,...children)=>typeof type==='function'?type(props):{type,props,children},
    useRef:value=>({current:value}),useEffect:()=>{},useState:value=>[value,()=>{}]
  };
  const noop=()=>{};
  class Audio {
    constructor(){players.push(this);this.paused=true}
    async play(){this.paused=false;this.onplay()}
    pause(){this.paused=true;this.onpause?.()}
    removeAttribute(){this.src=null}
    load(){}
  }
  const ctx={effect:fn=>fn(),slots:{inject:(_,fn)=>fn(),register:({key},view)=>{rows[key]=view}}};
  const load=({factory})=>factory(()=>react).apply(ctx);
  const link={click(){this.clicked=true}};
  let saved;
  runInNewContext(readFileSync(require.resolve('../integrations/client.js'),'utf8'),{
    document:{createElement:()=>link},Blob,URL:{createObjectURL:blob=>{saved=blob;return 'blob:test'}},
    window:{__ModuleLoader__:{load}},Audio,setTimeout:noop,clearTimeout:noop,
    requestAnimationFrame:noop,cancelAnimationFrame:noop
  });
  const data=await createService(example)('bgmhub_segments',{bgm_id:100});
  const block={kind:'tool-result',content:[{type:'text',text:JSON.stringify(data)}]};
  const tree=rows.bgmhub_segments({block,toolName:'bgmhub_segments'});
  const buttons=[];
  function walk(n){
    if(n?.props?.['aria-label']?.startsWith('试听 '))buttons.push(n.props.onClick);
    n?.children?.forEach(walk);
  }
  walk(tree);
  assert.equal(buttons.length,3);
  assert.equal(players.length,0);
  buttons[1]();
  assert.equal(players[0].currentTime,3);
  buttons[2]();
  assert.equal(players[0].paused,true);
  assert.equal(players[0].src,null);
  assert.equal(players[1].currentTime,13);
  players[1].currentTime=24;
  players[1].ontimeupdate();
  assert.equal(players[1].paused,true);
  assert.equal(players[1].src,null);
  const plan=await createService(example)('bgmhub_stitch',{phases:[{ms:5000},{ms:6000}],crossfade_ms:600});
  block.content[0].text=JSON.stringify(plan);
  const view=rows.bgmhub_stitch({block,toolName:'bgmhub_stitch'});
  const save=view.children[0].children.find(n=>n?.children?.[0]==='保存剪辑方案');
  save.props.onClick();
  assert.equal(link.download,'timeline.bgmhub.json');
  assert.equal(link.clicked,true);
  assert.deepEqual(JSON.parse(await saved.text()),JSON.parse(JSON.stringify(plan)));
  assert.equal(players.length,2);
});

test('DSH timeline: local selection, exact offsets and fade, seek, replay, release and rejected plans',async()=>{
  const rows={},hooks=[],players=[],revoked=[],decoded=[];
  let cursor,blob;
  const noop=()=>{};
  const react={
    createElement:(type,props,...children)=>typeof type==='function'?type(props):{type,props,children},
    useRef:value=>hooks[cursor++]??={current:value},useEffect:noop,
    useState(value){const state=hooks[cursor++]??={value};return [state.value,v=>{state.value=v}]}
  };
  class Audio {
    constructor(){players.push(this);this.paused=true}
    async play(){this.paused=false;this.onplay()}
    pause(){this.paused=true;this.onpause?.()}
    removeAttribute(){this.src=null}
    load(){}
  }
  class OfflineAudioContext {
    createBuffer(numberOfChannels,length){
      const data=Array.from({length:numberOfChannels},()=>new Float32Array(length));
      return {numberOfChannels,length,getChannelData:ch=>data[ch]};
    }
    async decodeAudioData(file){
      decoded.push(file.name);
      const samples=new Float32Array(file.short?1:48*6);
      // Isolated sample markers in the overlap and at both source boundaries.
      if(file.name==='101.wav'){samples[48]=.25;samples[144]=.25;samples[168]=.25}
      else{samples[0]=.5;samples[24]=.5;samples[95]=.5}
      return {sampleRate:48000,length:samples.length,numberOfChannels:1,getChannelData:()=>samples};
    }
  }
  const load=({factory})=>factory(()=>react).apply({effect:noop,slots:{inject:(_,fn)=>fn(),register:({key},view)=>{rows[key]=view}}});
  runInNewContext(readFileSync(require.resolve('../integrations/client.js'),'utf8'),{
    Blob,URL:{createObjectURL:b=>{blob=b;return 'blob:mix'},revokeObjectURL:s=>revoked.push(s)},
    window:{__ModuleLoader__:{load},OfflineAudioContext},Audio,setTimeout:noop,clearTimeout:noop,
    requestAnimationFrame:noop,cancelAnimationFrame:noop
  });
  const plan={format:'bgmhub-stitch-1',duration_ms:4,crossfade_ms:1,joins:[{at_ms:2}],clips:[
    {title:'A',segments:[],bgm_id:101,start_ms:1,end_ms:4,timeline_start_ms:0,timeline_end_ms:2},
    {title:'B',segments:[],bgm_id:102,start_ms:0,end_ms:2,timeline_start_ms:2,timeline_end_ms:4}
  ]};
  function render(p=plan){
    cursor=0;
    const block={kind:'tool-result',content:[{type:'text',text:JSON.stringify(p)}]};
    return rows.bgmhub_stitch({block,toolName:'bgmhub_stitch'});
  }
  function find(predicate){
    const nodes=[];
    function walk(n){if(n?.type&&predicate(n))nodes.push(n);n?.children?.forEach(walk)}
    walk(render());return nodes[0];
  }
  const file=(id,short=false)=>({name:id+'.wav',short,arrayBuffer(){return this}});
  const select=(...files)=>find(n=>n.props?.type==='file').props.onChange({target:{files}});
  const click=label=>find(n=>n.type==='button'&&n.children[0]===label).props.onClick();
  const alert=()=>find(n=>n.props?.role==='alert')?.children[0];
  assert.equal(render({...plan,duration_ms:1000000}).type,'details');
  assert.equal(render({...plan,joins:[{at_ms:1}]}).type,'details');
  assert.equal(find(n=>n.props?.['aria-label']==='整段进度').props.max,4);
  await select(file(101),file(101));assert.match(alert(),/多个文件/);
  await select(file(102),file(999));assert.equal(decoded.length,0);
  await select(file(101,true));assert.match(alert(),/长度不足/);assert.equal(blob,undefined);
  await select(file(101));assert.equal(players.length,0);assert.ok(!decoded.includes('999.wav'));
  const wav=new DataView(await blob.arrayBuffer());
  assert.equal(wav.byteLength,44+4*48*4);assert.equal(wav.getUint32(24,true),48000);
  const sample=frame=>wav.getInt16(44+frame*4,true);
  assert.deepEqual([0,96,120,191].map(sample),[8192,8192,12288,16384]);
  click('播放整段');const audio=players[0];assert.equal(audio.src,'blob:mix');
  find(n=>n.type==='button'&&n.props.title==='B').props.onClick();assert.equal(audio.currentTime,.002);
  click('暂停整段');assert.ok(audio.paused);
  click('播放整段');audio.onended();click('重新播放整段');assert.equal(players[1].currentTime,0);
  click('清除');assert.equal(players[1].src,null);assert.deepEqual(revoked,['blob:mix']);
  const pending=select(file(101),file(102));click('取消');await pending;
  assert.equal(find(n=>n.props?.download),undefined);
});
