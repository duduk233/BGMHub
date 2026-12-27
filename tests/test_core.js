'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {prepare}=require('../core/search.js');
const {sceneLinks,segmentSelection}=require('../web/scene_links.js');
const {search,schema,record,compare}=require('../find.js');

function library(){
  const fields=['cue.storm','cue.calm','color.wood','mix.drive'];
  const spec={sourceFields:['artist'],tags:[
    {id:fields[0],emotional:true,aliases:['rain'],use:'core'},
    {id:fields[1],emotional:true},{id:fields[3],use:'energy'}
  ],groups:[{prefix:'color',use:'timbre',terms:['wood']}]};
  const span=(start_ms,end_ms,values)=>({start_ms,end_ms,values});
  const tracks=[{id:'Alpha #1, 雨&风',title:'Rain',source:{artist:'A'},duration_ms:8000,
    segments:[span(0,4000,'2012'),span(4000,8000,'0210')]},
    {id:'untagged',title:'untagged',duration_ms:8000,segments:[]}];
  return {fields,spec,tracks,default_ms:8000,info:{format:'test'}};
}

test('a cue can cross annotation boundaries, end exactly on one, or sit in a gap',()=>{
  const segments=library().tracks[0].segments;
  assert.deepEqual(segmentSelection(segments,3000,4000),{selected:[1],label:'1'});
  assert.deepEqual(segmentSelection(segments,4000,5000),{selected:[2],label:'2'});
  assert.deepEqual(segmentSelection(segments,3900,4100),{selected:[1,2],label:'1–2'});
  segments[1].start_ms=5000;
  assert.deepEqual(segmentSelection(segments,4000,5000),{selected:[],label:''});
});

test('merged filter windows preserve exclusions and uncertainty without exporting raw votes',()=>{
  const doc=library(),track=doc.tracks[0];
  const span={start_ms:4000,end_ms:7000};
  const query=mode=>({query:track.id,at_ms:4000,phases:[{ms:2500,[mode]:['storm']}]});
  track.audit=[{...span,positive:[0]}];
  const expected=prepare(doc).find(query('must'));
  delete track.audit;
  track.filter_windows={0:[span]};
  const api=prepare(doc),actual=api.find(query('must'));
  assert.deepEqual(actual,expected);
  assert.equal(actual[0].uncertain,true);
  assert.deepEqual(api.find(query('exclude')),[]);
  assert.deepEqual(api.describe(actual[0]).prior,[]);
});

test('custom roles, aliases, filters and nonnumeric IDs work without a game profile',()=>{
  const doc=library();
  const q={phases:[{ms:4000,must:['rain'],energy:'2'},{ms:4000,must:['calm'],energy:'0'}],ranking:'emotion'};
  const [h,unknown]=search(doc,q).hits;
  assert.equal(h.id,doc.tracks[0].id);
  assert.equal(h.score,1);
  assert.equal(h.turns[0].score,1);
  assert.deepEqual(h.joins[0].shared,['color.wood']);
  assert.equal(unknown.uncertain,true);
  assert.equal(unknown.turns[0].score,0);
  assert.equal(unknown.stages[0].values['cue.storm']['?'],4000);
  assert.equal(search(doc,{...q,source:{artist:'A'}}).hits.length,1);
  assert.throws(()=>search(doc,{phases:[{ms:1000,must:['wood']}]}));
  assert.throws(()=>search(doc,{...q,source:{city:'none'}}));
  for(const key of ['bgm_id','game_range','node_params'])assert.ok(!Object.hasOwn(h,key));
});

test('empty presets, encoded clip links and exported evidence round-trip',()=>{
  const doc=library(),api=prepare(doc),links=sceneLinks(doc,api,[]);
  assert.equal(links.open('').phases[0].ms,8000);
  const hash='#clip='+encodeURIComponent(doc.tracks[0].id)+',12,4567';
  const request=links.open(hash),h=api.find(request)[0];
  assert.equal(links.address(request,h),hash);
  assert.equal(h.start_ms,12);
  assert.equal(api.find({...request,query:request.query.toLowerCase()}).length,0);
  const data=JSON.parse(JSON.stringify({info:doc.info,request,candidate:api.describe(h)}));
  assert.deepEqual(links.restore(data).pinned,request);
  data.candidate.score=42;
  assert.throws(()=>links.restore(data));
});

test('version selection survives export and restore only for versioned catalogs',()=>{
  const doc=library(),q={source:{version:'2.0'},phases:[{ms:2000}]};
  doc.tracks[0].source.version='2.0';
  assert.throws(()=>sceneLinks(doc,prepare(doc),[]).form(q));
  doc.spec.sourceFields.push('version');
  const api=prepare(doc),links=sceneLinks(doc,api,[]);
  assert.equal(api.find(q).length,1);
  assert.equal(api.find({...q,source:{version:'2'}}).length,0);
  const saved=record(doc,api,q,1);
  assert.deepEqual(links.restore(saved).request.source,q.source);
});

test('versioned public view uses the version while local playback keeps the source path',()=>{
  const {readFileSync}=require('node:fs');
  const code=readFileSync(require.resolve('../libraries/local/view.js'),'utf8');
  const view=require('node:vm').runInNewContext(code+'\nlibraryView');
  const doc=library(),track=doc.tracks[0];
  doc.spec.sourceFields.push('version');
  track.source={version:'2.0',zh:'雨',en:'Rain',alias:'Spring'};
  track.source_file='A B/rain.ogg';
  const local=view(doc,[],'./');
  assert.equal(local.audio(track),'./A%20B/rain.ogg');
  assert.equal(local.publicView,false);
  doc.info.format='genshin-pv-web-1';
  delete track.source_file;
  const web=view(doc,[],'https://library.invalid/');
  assert.equal(web.audio(track),'https://library.invalid/2.0.ogg');
  assert.equal(web.trackLabel(track).title,'2.0 雨');
  assert.equal(web.trackLabel(track).subtitle,'Spring　Rain');
  assert.ok(web.browseFirst&&web.fullTrack&&web.cloud);
  assert.equal(web.cloudPrefix+web.mixKey('genshin-pv-2.0'),web.audio(track));
  for(const id of ['../2.0','genshin-pv-2.0?x','genshin-pv-../2.0','2.0',20])assert.equal(web.mixKey(id),null);
});

test('empty dictionary supports timing and loudness but rejects missing energy',()=>{
  const doc={fields:[],spec:{tags:[]},tracks:[{id:'x',duration_ms:1000,segments:[],loudness:Array(10).fill(-200)}]};
  const api=prepare(doc);
  assert.equal(api.find({phases:[{ms:1000}],shape:'steady'})[0].edge.entry,-20);
  assert.throws(()=>api.compile([{ms:1000,energy:'0'}]));
});

test('duplicate IDs and ambiguous aliases cannot select the wrong evidence',()=>{
  const d=library();d.tracks[1].id=d.tracks[0].id;
  assert.throws(()=>prepare(d));
  const x=library();x.spec.tags[0].aliases.push('calm');
  assert.throws(()=>prepare(x));
});

test('agent can discover custom roles and re-check both sides of a join against the library',()=>{
  const doc=library(),api=prepare(doc),s=schema(doc,api);
  assert.equal(s.tags[0].emotional,true);
  assert.equal(s.tags[2].preferenceOnly,true);
  assert.equal(s.energy,'mix.drive');
  const q={phases:[{ms:4000,prefer:['rain']}],limit:1};
  const a=record(doc,api,q,1),b=record(doc,api,{phases:[{ms:4000,prefer:['calm']}]},1);
  assert.deepEqual(compare(doc,api,a,b),{span_ms:1000,from:null,to:null,delta_lu:null,shared:['color.wood']});
  assert.throws(()=>record(doc,api,q,2));
  assert.throws(()=>record(doc,api,{...q,source:{artist:'A'}},1));
  b.candidate.end_ms--;
  assert.throws(()=>compare(doc,api,a,b));
});
