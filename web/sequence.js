/* Preview an authorized library with native browser media elements. The incoming
   track's clock drives the timeline, including during an outgoing fade. */
'use strict';
function sequenceTransport(plan,source,paint,makeAudio=()=>new Audio(),scheduler=globalThis){
  const {clips,duration_ms:duration}=plan;
  let fade=plan.crossfade_ms,position=0,state='paused',volume=1;
  let current=-1,closed=false,attempt=0,frame,timer;
  const decks=new Map();
  const running=()=>state==='playing'||state==='loading';
  const show=()=>paint({position,duration,state});
  const offset=(i,ms)=>clips[i].start_ms+ms-clips[i].timeline_start_ms;
  function deck(i){
    if(decks.has(i))return decks.get(i);
    const audio=makeAudio();
    // Some mobile browsers only support hardware volume. Use clean cuts there.
    audio.volume=0.5;if(audio.volume!==0.5)fade=0;
    audio.preload='auto';audio.src=source(clips[i]);
    audio.currentTime=clips[i].start_ms/1000;
    decks.set(i,audio);
    return audio;
  }
  function detach(audio){
    audio.onplaying=audio.onwaiting=audio.onerror=audio.onended=audio.onpause=audio.ontimeupdate=null;
  }
  function release(i){
    const audio=decks.get(i);
    detach(audio);
    audio.pause();audio.removeAttribute('src');audio.load();decks.delete(i);
  }
  function stop(next){
    attempt++;state=next;
    scheduler.cancelAnimationFrame(frame);scheduler.clearTimeout(timer);
    for(const audio of decks.values())audio.pause();
    if(!closed)show();
  }
  function levels(){
    if(current<0)return;
    const tail=decks.get(current-1);
    const gain=tail&&fade?Math.min(1,Math.max(0,(position-clips[current].timeline_start_ms)/fade)):1;
    const main=decks.get(current);
    main.volume=volume*gain;main.muted=!volume;
    if(!tail)return;
    if(gain===1||tail.ended||tail.error||tail.currentTime*1000>=clips[current-1].end_ms){release(current-1);main.volume=volume}
    else{tail.volume=volume*(1-gain);tail.muted=!volume}
  }
  function update(){
    if(closed||state!=='playing')return;
    const audio=decks.get(current),clip=clips[current];
    if(audio.seeking||audio.readyState<1)return;
    const ms=clip.timeline_start_ms+Math.round(audio.currentTime*1000)-clip.start_ms;
    if(ms>=clip.timeline_end_ms||(audio.ended&&ms+5>=clip.timeline_end_ms)){move(clip.timeline_end_ms,true,true);return}
    if(audio.ended){stop('error');return}
    position=Math.max(clip.timeline_start_ms,ms);levels();show();
  }
  function tick(id){
    if(id!==attempt||state!=='playing')return;
    update();
    if(id===attempt&&state==='playing')frame=scheduler.requestAnimationFrame(()=>tick(id));
  }
  // Keep enforcing the cut when animation frames are suspended in a hidden tab.
  function arm(id){
    if(id!==attempt||state!=='playing')return;
    const remaining=clips[current].timeline_end_ms-position;
    timer=scheduler.setTimeout(()=>{
      if(id!==attempt)return;
      update();arm(id);
    },decks.has(current-1)?30:Math.max(20,remaining));
  }
  function move(ms,play,advance=false){
    if(closed)return;
    position=Math.max(0,Math.min(duration,Math.round(ms)));
    if(position===duration){stop('ended');return}
    const id=++attempt;
    scheduler.cancelAnimationFrame(frame);scheduler.clearTimeout(timer);
    current=clips.findLastIndex(c=>c.timeline_start_ms<=position);
    const audio=deck(current);
    const overlap=current>0&&position<clips[current].timeline_start_ms+fade;
    const tail=overlap?deck(current-1):null;
    if(tail){
      detach(tail);
      // Don't play past the authorized interval while the next element buffers.
      if(!advance||audio.readyState<3)tail.pause();
      tail.ontimeupdate=()=>{if(tail.currentTime*1000>=clips[current-1].end_ms)tail.pause()};
    }
    state=play?'loading':'paused';
    for(const [i,other] of decks){
      if(other!==audio&&other!==tail)release(i);
      else if(!play)other.pause();
    }
    const valid=()=>!closed&&id===attempt&&running();
    const fail=()=>{if(valid())stop('error')};
    audio.onerror=fail;
    audio.onpause=()=>{if(valid()&&audio.paused&&!audio.ended)stop('paused')};
    audio.onended=audio.ontimeupdate=()=>{if(valid())update()};
    audio.onwaiting=()=>{
      if(!valid())return;
      state='loading';tail?.pause();show();
    };
    audio.onplaying=()=>{
      if(!valid()||audio.paused)return;
      state='playing';
      if(tail&&decks.has(current-1)&&tail.paused){
        tail.play().catch(()=>{
          if(valid()&&state==='playing'&&decks.get(current-1)===tail){release(current-1);levels()}
        });
      }
      if(current+1<clips.length)deck(current+1);
      scheduler.cancelAnimationFrame(frame);scheduler.clearTimeout(timer);
      tick(id);arm(id);
    };
    if(!advance)audio.currentTime=offset(current,position)/1000;
    if(tail&&!advance)tail.currentTime=offset(current-1,position)/1000;
    levels();show();
    if(!play)return;
    if(audio.error){fail();return}
    audio.play().then(()=>{if(valid()&&!audio.paused&&state==='loading')audio.onplaying()},fail);
  }
  function play(ms=position){move(ms===duration?0:ms,true)}
  return {play,seek:ms=>move(ms,running()),toggle:()=>running()?stop('paused'):play(),
    setVolume(value){volume=value;levels()},
    close(){closed=true;stop('paused');for(const i of decks.keys())release(i)}};
}
if(typeof module!=='undefined')module.exports={sequenceTransport};
