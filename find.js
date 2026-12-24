/* Read-only CLI, using the same adapter and search as the offline page. */
'use strict';
const fs=require('node:fs');
const core=require('./core/search.js');
const {sceneLinks}=require('./web/scene_links.js');
const help=`BGMHub · 本地片段检索
  node find.js --demo
  node find.js [--profile 名称] 曲库.json --schema
  node find.js [--profile 名称] 曲库.json 查询.json [--record 名次] [--out 新文件.json]
  node find.js [--profile 名称] 曲库.json --join 前段.json 后段.json

查询文件传 - 从标准输入读取。默认输出 UTF-8 JSON。--record 输出网页可载入的依据。`;
const read=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
function search(doc,request,engine=core){
  const api=engine.prepare(doc);
  const {hits,...diagnostics}=api.explain(request);
  return {info:doc.info,request,diagnostics,hits:hits.map(api.describe)};
}
function schema(doc,api){
  return {info:doc.info,sourceFields:api.sourceFields,energy:api.energyField,
    tags:api.descriptors.map(({id,aliases,definition,use},i)=>({id,aliases,definition,use,
      emotional:api.emotional(i),preferenceOnly:api.preferenceOnly.has(i)}))};
}
// Export the exact form that can be restored by the offline page. Reject CLI-only conditions.
function record(doc,api,request,rank){
  const hits=api.find(request);
  if(!Number.isSafeInteger(rank)||rank<1||rank>hits.length)throw Error('所选名次没有候选');
  const links=sceneLinks(doc,api,[]);
  const data={info:doc.info,request:links.form(request),candidate:api.describe(hits[rank-1])};
  if(links.restore(data).rank!==rank)throw Error('网页无法复现此排名');
  return data;
}
function compare(doc,api,left,right){
  const links=sceneLinks(doc,api,[]);
  const clip=data=>{
    links.restore(data);
    const {start_ms,end_ms}=data.candidate;
    const track=doc.tracks.find(t=>api.idOf(t)===api.idOf(data.candidate));
    return {track,start_ms,end_ms};
  };
  return api.join(clip(left),clip(right));
}
function main(args){
  let engine=core;
  if(args[0]==='--profile'){
    const [,profile]=args.splice(0,2);
    if(!profile||!/^[a-z][a-z0-9_-]*$/.test(profile))throw Error('无效的曲库适配器名称');
    if(profile!=='local')engine=require(`./libraries/${profile}/adapter.js`);
  }
  const [file,action,a,b]=args;
  if(file&&action){
    const doc=read(file);
    if(action==='--schema'&&args.length===2)return schema(doc,engine.prepare(doc));
    if(action==='--join'&&args.length===4)return compare(doc,engine.prepare(doc),read(a),read(b));
    if(!action.startsWith('--')){
      const q=read(action==='-'?0:action);
      if(args.length===2)return search(doc,q,engine);
      if(args.length===4&&a==='--record')return record(doc,engine.prepare(doc),q,Number(b));
    }
  }
  throw Error(help);
}
function cli(args){
  if(args.length===1&&['--help','-h'].includes(args[0]))return console.log(help);
  if(args.length===1&&args[0]==='--demo'){
    const {hits}=search(require('./examples/library.json'),require('./examples/query.json'));
    console.log('示例数据 · 前 10 秒必须紧张，后 8 秒偏好平静（无音频）');
    hits.forEach((h,i)=>console.log(`${i+1}. ${h.id} ${h.title}  ${h.start_ms/1000}–${h.end_ms/1000} 秒  ${h.uncertain?'覆盖待判':'匹配分 '+h.score.toFixed(3)}`));
    return;
  }
  const file=args.at(-2)==='--out'?args.splice(-2)[1]:null;
  const json=JSON.stringify(main(args))+'\n';
  if(file===null)process.stdout.write(json);
  else fs.writeFileSync(file,json,{flag:'wx',mode:0o600});
}
if(require.main===module){
  try{cli(process.argv.slice(2))}
  catch(e){console.error(e.code==='EEXIST'?`文件已存在，未覆盖：${e.path}`:e.message);process.exitCode=1}
}
module.exports={search,schema,record,compare};
