#!/usr/bin/env node
'use strict';
// Read-only MCP stdio transport (legacy initialize handshake, newline-delimited JSON-RPC).
const {createInterface}=require('node:readline');
const {tools,instructions,createService}=require('./miliastra.js');
const {version}=require('../package.json');
const versions=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'];
async function dispatch(message,call){
  const {method,id,params}=message??{};
  const answer={jsonrpc:'2.0',id:id??null};
  const fail=(code,message)=>({...answer,error:{code,message}});
  if(message?.jsonrpc!=='2.0'||typeof method!=='string')return fail(-32600,'Invalid Request');
  if(id===undefined)return;
  switch(method){
    case 'initialize':return {...answer,result:{protocolVersion:versions.includes(params?.protocolVersion)?params.protocolVersion:versions[0],
      serverInfo:{name:'bgmhub-miliastra',version},capabilities:{tools:{}},instructions}};
    case 'ping':return {...answer,result:{}};
    case 'tools/list':return {...answer,result:{tools}};
    case 'tools/call':{
      if(!tools.some(t=>t.name===params?.name))return fail(-32602,'Unknown tool');
      try{
        const result=await call(params.name,params.arguments);
        return {...answer,result:{content:[{type:'text',text:JSON.stringify(result)}]}};
      }catch(e){return {...answer,result:{isError:true,content:[{type:'text',text:e.message}]}}}
    }
    default:return fail(-32601,'Method not found');
  }
}
async function main(){
  const call=createService();
  const [cmd,...args]=process.argv.slice(2);
  if(cmd){
    const fs=require('node:fs');
    const read=file=>{
      let text;
      try{text=fs.readFileSync(file,'utf8')}catch{throw Error(`无法读取 ${file}，请核对文件路径和权限`)}
      try{return JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error(`${file} 需要有效的 UTF-8 JSON`)}
    };
    if(cmd==='plan'&&args.length===2){
      if(fs.existsSync(args[1]))throw Error(`文件已存在，请选择新的输出文件：${args[1]}`);
      const plan=await call('bgmhub_stitch',read(args[0]));
      fs.writeFileSync(args[1],JSON.stringify(plan,null,2)+'\n',{flag:'wx'});
      console.log(`${plan.clips.length} 段 · ${plan.duration_ms/1000} 秒 · ${args[1]}`);
    }else if(cmd==='render'&&args.length===3){
      const plan=read(args[0]);
      require('./render.js').render(plan,args[1],args[2]);
      console.log(`${plan.duration_ms/1000} 秒 · ${args[2]}`);
    }else if(cmd==='--version')console.log(version);
    else{
      console.log(`BGMHub ${version} · 千星奇域配乐\n\n`+
        'bgmhub-miliastra                启动 MCP 服务，等待标准输入\n'+
        'bgmhub-miliastra plan query.json timeline.bgmhub.json\n'+
        'bgmhub-miliastra render timeline.bgmhub.json LOCAL_AUDIO_DIR output.wav\n\n'+
        'plan：按 2–6 个阶段生成方案，时间单位为毫秒。\n'+
        'render：使用本机 FFmpeg 和按曲目 ID 命名的授权音源，保留现有输出文件。\n'+
        'https://github.com/duduk233/BGMHub/tree/main/integrations');
      if(cmd!=='--help')process.exitCode=1;
    }
    return;
  }
  for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
    let input;
    try{input=JSON.parse(line)}catch{console.log(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}));continue}
    const reply=await dispatch(input,call);
    if(reply)console.log(JSON.stringify(reply));
  }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
module.exports={dispatch};
