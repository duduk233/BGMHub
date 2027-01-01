'use strict';
const fs=require('node:fs');
const {version}=require('../package.json');
const {battleExample}=require('./stitch.js');

const help=`BGMHub ${version} · https://bgm.070077.xyz/
用法：bgmhub-miliastra <命令>（无参数启动 MCP stdio）
  schema                          列出标签、用法和场景
  search query.json [--brief]     单首连续选段，例如 {"scene":21}
  segments 10128                  列出一首曲目的全部标注段
  stitch query.json [--brief]     2–6 阶段跨曲拼接，含网页链接
  stitch --example [--brief]      50 秒四阶段示例
  plan query.json timeline.bgmhub.json
  render timeline.bgmhub.json LOCAL_AUDIO_DIR output.wav
用 - 代替查询文件可从标准输入读取 UTF-8 JSON。时间单位为毫秒。
查询默认输出完整 JSON。--brief 保留听感 notes，省略详细打分依据。plan 写入新文件。
render 需要 FFmpeg 和按数字 ID 命名的本地授权音源。`;

function read(file){
  const label=file==='-'?'标准输入':file;
  let text;
  try{text=fs.readFileSync(file==='-'?0:file,'utf8')}
  catch{throw Error(`无法读取 ${label}，请核对文件路径和权限`)}
  try{return JSON.parse(text.replace(/^\uFEFF/,''))}
  catch{throw Error(`${label} 需要有效的 UTF-8 JSON`)}
}

function brief(result){
  const key=result.clips?'clips':'candidates';
  return {...result,[key]:result[key].map(c=>({
    bgm_id:c.bgm_id,title:c.title,timeline_start_ms:c.timeline_start_ms,timeline_end_ms:c.timeline_end_ms,
    start_ms:c.start_ms,end_ms:c.end_ms,...(c.clip_note?{clip_note:c.clip_note}:{}),
    ...(c.clip_scene?{clip_scene:c.clip_scene}:{}),
    segments:c.segments.map(s=>s.number),notes:c.segments,reasons:c.reasons,alternatives:c.alternatives,url:c.url,
    uncertain:c.uncertain,needsReview:c.needsReview,top_tied:c.top_tied,cue:c.cue,
    pending:[...new Set(c.stages.flatMap(s=>s.pending))]
  }))};
}

async function run([cmd,...args],call,write=console.log){
  if(cmd==='--help'&&!args.length)return write(help);
  if(cmd==='--version'&&!args.length)return write(version);
  if(cmd==='plan'&&args.length===2){
    if(fs.existsSync(args[1]))throw Error(`文件已存在，请选择新的输出文件：${args[1]}`);
    const plan=await call('bgmhub_stitch',read(args[0]));
    fs.writeFileSync(args[1],JSON.stringify(plan,null,2)+'\n',{flag:'wx'});
    return write(`${plan.clips.length} 段 · ${plan.duration_ms/1000} 秒 · ${args[1]}`);
  }
  if(cmd==='render'&&args.length===3){
    const plan=read(args[0]);
    require('./render.js').render(plan,args[1],args[2]);
    return write(`${plan.duration_ms/1000} 秒 · ${args[2]}`);
  }
  const compact=['search','stitch'].includes(cmd)&&args.at(-1)==='--brief';
  if(compact)args.pop();
  let input;
  if(cmd==='schema'&&!args.length)input={};
  else if(cmd==='segments'&&args.length===1&&/^[1-9]\d*$/.test(args[0]))input={bgm_id:Number(args[0])};
  else if(['search','stitch'].includes(cmd)&&args.length===1){
    input=cmd==='stitch'&&args[0]==='--example'?{...battleExample,alternatives:5}:read(args[0]);
  }else throw Error('命令或参数无效。\n'+help);
  const result=await call('bgmhub_'+cmd,input);
  if(cmd==='schema')result.instructions='多阶段默认用 stitch；单阶段、连续原曲或预设用 search；全曲拆段用 segments。时间为整数毫秒。'+require('./miliastra.js').review;
  write(JSON.stringify(compact?brief(result):result));
}
module.exports={run};
