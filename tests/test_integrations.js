'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {spawnSync}=require('node:child_process');
const {runInNewContext}=require('node:vm');
const {dispatch}=require('../integrations/mcp.js');
const {createService,decode,tools}=require('../integrations/miliastra.js');

function example(){
  const doc=structuredClone(require('../examples/library.json'));
  doc.tracks.forEach((t,i)=>{t.bgm_id=100+i});
  return doc;
}

test('one catalog load, cue bounds, full segment times and no leaking raw rows',async()=>{
  let calls=0;
  const run=createService(async()=>{calls++;return example()});
  const [s,h,t]=await Promise.all([run('bgmhub_schema'),run('bgmhub_search',{phases:require('../examples/query.json').phases}),
    run('bgmhub_segments',{bgm_id:100})]);
  assert.equal(calls,1);
  assert.equal(s.scenes.length,21);
  assert.equal(t.segments.length,3);
  assert.equal(t.segments[2].end_ms,24000);
  assert.equal(h.candidates[0].url,'https://bgmhub.pages.dev/#clip=100,3000,21000');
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
  assert.equal(require('../package.json').version,readFileSync(require.resolve('../VERSION'),'utf8').trim());
});

test('DSH cards: no autoplay, exact clip start, one active player, release at end',async()=>{
  const rows={},players=[];
  const react={
    createElement:(type,props,...children)=>typeof type==='function'?type(props):{type,props,children},
    useRef:()=>({current:null}),useEffect:()=>{},useState:value=>[value,()=>{}]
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
