'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {clipTransport}=require('../web/transport.js');
const {sequenceTransport}=require('../web/sequence.js');

test('catalog export loads only requested WAVs, on demand and without redirects',async()=>{
  const source=require('node:fs').readFileSync(require.resolve('../web/timeline.js'),'utf8');
  const {libraryFiles}=require('node:vm').runInNewContext(source+'\n;({libraryFiles})',{URL});
  const base='http://127.0.0.1:18773/player.html';
  const {signal}=new AbortController();
  const requests=[];
  const read=async(url,options)=>{
    requests.push(url.href);
    assert.equal(options.signal,signal);
    assert.equal(options.redirect,'error');
    return {ok:true,headers:{get:()=>null},arrayBuffer:async()=>new ArrayBuffer(4)};
  };
  const files=libraryFiles([2,7],id=>'music/'+id+'.wav',base,signal,read);
  assert.equal(requests.length,0);
  assert.equal((await files.get(7).arrayBuffer()).byteLength,4);
  assert.deepEqual(requests,['http://127.0.0.1:18773/music/7.wav']);
  for(const invalid of ['//other.invalid/7.wav','7.html','file:///7.wav']){
    assert.throws(()=>libraryFiles([7],()=>invalid,base,signal,read));
  }
  const large=libraryFiles([2],()=>'2.wav',base,signal,async()=>({
    ok:true,headers:{get:()=>String(129*1024*1024)}
  }));
  await assert.rejects(large.get(2).arrayBuffer(),/128 MiB/);
});

function setup(start=65200,end=115200){
  const events=[],queue=new Map();
  let id=0;
  const schedule=fn=>{queue.set(++id,fn);return id};
  const cancel=n=>queue.delete(n);
  const scheduler={setTimeout:schedule,requestAnimationFrame:schedule,clearTimeout:cancel,cancelAnimationFrame:cancel};
  const media={
    currentTime:0,paused:true,readyState:0,
    play(){this.paused=false;return Promise.resolve()},
    pause(){this.paused=true;this.onpause?.()},
    removeAttribute(key){assert.equal(key,'src');this.detached=true},load(){},
    ready(){this.readyState=4;this.onplaying()}
  };
  const controls=clipTransport(media,start,end,info=>events.push(info),scheduler);
  return {controls,media,queue,last:()=>events.at(-1),events};
}

test('metadata pending: clock starts at zero even with a nonzero source offset',async()=>{
  const {controls,media,last}=setup();
  await controls.play();
  assert.deepEqual(last(),{state:'loading',position:0,duration:50000});
  assert.equal(media.currentTime,65.2);
  media.ready();media.currentTime=67.4;media.ontimeupdate();
  assert.equal(last().position,2200);
  controls.toggle();controls.seek(0);
  assert.deepEqual(last(),{state:'paused',position:0,duration:50000});
  assert.equal(media.currentTime,65.2);
  controls.seek(9000);await controls.toggle();media.ready();
  assert.equal(media.currentTime,74.2);
  media.onwaiting();assert.equal(last().state,'loading');
  media.ready();assert.equal(last().position,9000);
});

test('the background timer enforces the end; replay and Home return to the clip start',async()=>{
  const {controls,media,last,queue}=setup(0,2345);
  await controls.play();media.ready();media.currentTime=2.4;
  [...queue.values()].at(-1)();
  assert.deepEqual(last(),{state:'ended',position:2345,duration:2345});
  assert.equal(media.paused,true);assert.equal(queue.size,0);
  await controls.toggle();assert.equal(media.currentTime,0);
  media.ready();controls.seek(5000);assert.equal(last().state,'ended');
  controls.seek(-300);assert.equal(last().position,0);assert.equal(last().state,'paused');
  controls.close();assert.ok(media.detached);
});

test('late playback failure cannot overwrite another selection or a requested pause',async()=>{
  const {controls,media,last,events,queue}=setup();
  let reject;
  media.play=()=>new Promise((_,fail)=>{reject=fail});
  const p=controls.play();controls.toggle();reject(Error('interrupted'));await p;
  assert.equal(last().state,'paused');
  const next=controls.play(),count=events.length;
  controls.close();reject(Error('replaced'));await next;
  assert.equal(events.length,count);assert.equal(queue.size,0);assert.equal(media.onerror,null);
});

test('a short file and a rejected play request show an error without losing the duration',async()=>{
  const {controls,media,last}=setup();
  await controls.play();media.ready();media.currentTime=69;media.onended();
  assert.equal(last().state,'error');assert.equal(last().duration,50000);
  const bad=setup();bad.media.play=async()=>{throw Error('offline')};
  await bad.controls.play();assert.equal(bad.last().state,'error');
  assert.throws(()=>setup(100,100));
});

function sequence(fade=800,hardwareVolume=false){
  const sources=[],events=[],queue=new Map();
  let serial=0;
  const enqueue=fn=>{queue.set(++serial,fn);return serial},cancel=id=>queue.delete(id);
  const scheduler={requestAnimationFrame:enqueue,cancelAnimationFrame:cancel,setTimeout:enqueue,clearTimeout:cancel};
  const plan={duration_ms:3000,crossfade_ms:fade,clips:[
    {bgm_id:1,timeline_start_ms:0,timeline_end_ms:1000,start_ms:5000,end_ms:6000+fade},
    {bgm_id:2,timeline_start_ms:1000,timeline_end_ms:3000,start_ms:9000,end_ms:11000}
  ]};
  function make(){
    const audio={paused:true,readyState:4,
      play(){this.paused=false;this.onplaying?.();return Promise.resolve()},
      pause(){this.paused=true;this.onpause?.()},removeAttribute(){delete this.src},load(){},
      time(seconds){this.currentTime=seconds;this.ontimeupdate?.()}};
    if(hardwareVolume)Object.defineProperty(audio,'volume',{get:()=>1,set:()=>{}});
    sources.push(audio);return audio;
  }
  const player=sequenceTransport(plan,c=>String(c.bgm_id),e=>events.push(e),make,scheduler);
  return {player,sources,queue,last:()=>events.at(-1)};
}

test('sequence starts on demand, follows the new source clock, and cleans up an overlap',()=>{
  const {player,sources,last,queue}=sequence();
  assert.equal(sources.length,0);player.play();
  const [a,b]=sources;
  assert.deepEqual(sources.map(m=>[m.src,m.currentTime,m.paused]),[['1',5,false],['2',9,true]]);
  a.time(6);b.time(9.2);player.setVolume(0.8);
  assert.equal(last().position,1200);assert.equal(b.volume,0.2);assert.ok(Math.abs(a.volume-0.6)<1e-6);
  b.onwaiting();assert.equal(last().state,'loading');assert.ok(a.paused);
  b.onplaying();player.toggle();assert.ok(a.paused&&b.paused);
  player.seek(1500);assert.equal(a.currentTime,6.5);assert.equal(b.currentTime,9.5);
  player.toggle();b.time(9.8);assert.ok(a.paused&&!a.src);assert.equal(b.volume,0.8);
  b.time(11);assert.deepEqual(last(),{position:3000,duration:3000,state:'ended'});
  player.toggle();assert.equal(last().position,0);
  player.close();assert.equal(queue.size,0);assert.ok(sources.every(m=>m.paused&&!m.src));
});

test('direct cuts, hardware volume fallback and failed preloads never leave two sources playing',()=>{
  for(const [fade,hardware] of [[0,false],[800,true]]){
    const {player,sources,last}=sequence(fade,hardware);player.play();
    const [a,b]=sources;const stale=a.onerror;
    a.time(6);stale();assert.ok(a.paused&&!b.paused);assert.equal(last().position,1000);
    player.setVolume(0);assert.ok(b.muted);player.close();
  }
  const {player,sources,last}=sequence();player.play();
  sources[1].error=Error('offline');sources[0].time(6);
  assert.equal(last().state,'error');assert.equal(last().position,1000);
  assert.ok(sources.every(m=>m.paused));player.close();
});
