'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {clipTransport}=require('../web/transport.js');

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
