'use strict';
// Explicit local CLI only. A plan never supplies a path, URL, filter or command.
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const rate=48000,framesPerMs=48,bytesPerFrame=4;

function validatePlan(plan){
  const {clips,duration_ms:duration,crossfade_ms:fade}=plan??{};
  if(plan?.format!=='bgmhub-stitch-1'||!Array.isArray(clips)||clips.length<2||clips.length>6||
      !Number.isSafeInteger(fade)||fade<0||fade>5000||!Number.isSafeInteger(duration)||duration<1||duration>600000)
    throw Error('需要 2–6 段的 BGMHub 拼接方案，导出时长最多 10 分钟');
  let cursor=0;
  for(const [i,c] of clips.entries()){
    const {bgm_id:id,start_ms:a,end_ms:b,timeline_start_ms:start,timeline_end_ms:end}=c??{};
    if(![id,a,b,start,end].every(Number.isSafeInteger)||id<1||a<0||b<=a||b>3600000||
        start!==cursor||end<=start||end>duration||end-start<fade||b-a!==end-start+(i<clips.length-1?fade:0))
      throw Error(`第 ${i+1} 段的曲目、起止时间或淡化余量无效`);
    cursor=end;
  }
  if(cursor!==duration)throw Error('时间线与总时长不符');
}

function render(plan,folder,output){
  validatePlan(plan);
  if(!/\.wav$/i.test(output))throw Error('输出文件扩展名须为 .wav');
  if(fs.existsSync(output))throw Error('输出文件已存在');
  const root=fs.realpathSync(folder),files=new Map();
  for(const item of fs.readdirSync(root,{withFileTypes:true})){
    const m=/^([1-9]\d*)\.(wav|flac|mp3)$/i.exec(item.name);
    if(item.isFile()&&m){
      const id=Number(m[1]);
      files.set(id,files.has(id)?null:item.name);
    }
  }
  const args=['-nostdin','-v','error','-xerror'],filters=[];
  for(const [i,c] of plan.clips.entries()){
    const name=files.get(c.bgm_id);
    if(!name)throw Error(`请为 ${c.bgm_id} 提供唯一的本地 WAV、FLAC 或 MP3`);
    const type=path.extname(name).slice(1).toLowerCase();
    args.push('-protocol_whitelist','file','-f',type,'-i',path.join(root,name));
    filters.push(`[${i}:a:0]aresample=${rate},aformat=sample_fmts=fltp:channel_layouts=stereo,`+
      `atrim=start_sample=${c.start_ms*framesPerMs}:end_sample=${c.end_ms*framesPerMs},asetpts=N/SR/TB[c${i}]`);
  }
  let head='c0';
  for(let i=1;i<plan.clips.length;i++){
    const op=plan.crossfade_ms?`acrossfade=ns=${plan.crossfade_ms*framesPerMs}:c1=tri:c2=tri`:'concat=n=2:v=0:a=1';
    filters.push(`[${head}][c${i}]${op}[out${i}]`);head='out'+i;
  }
  const size=plan.duration_ms*framesPerMs*bytesPerFrame;
  args.push('-filter_complex',filters.join(';'),'-map',`[${head}]`,'-f','s16le','pipe:1');
  const r=spawnSync('ffmpeg',args,{maxBuffer:size+65536,timeout:120000,windowsHide:true});
  if(r.error?.code==='ENOENT')throw Error('请安装 FFmpeg 并加入 PATH');
  if(r.error||r.status!==0)throw Error('FFmpeg 解码或拼接失败，请检查音源和时长');
  if(r.stdout.length!==size)throw Error('本地音源长度不足，未补音或导出');
  const header=Buffer.alloc(44);
  header.write('RIFF');header.writeUInt32LE(36+size,4);header.write('WAVEfmt ',8);
  header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22);
  header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*bytesPerFrame,28);
  header.writeUInt16LE(bytesPerFrame,32);header.writeUInt16LE(16,34);
  header.write('data',36);header.writeUInt32LE(size,40);
  const fd=fs.openSync(output,'wx');
  try{fs.writeFileSync(fd,header);fs.writeFileSync(fd,r.stdout)}finally{fs.closeSync(fd)}
}
module.exports={render,validatePlan};
