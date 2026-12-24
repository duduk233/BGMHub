/* The browser plays absolute source times. All controls use elapsed clip milliseconds. */
'use strict';
function clipTransport(media, start, end, paint, scheduler=globalThis){
  const duration=end-start;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||duration<=0)throw Error('无效的试听区间');
  let position=0,state='paused',frame,timer,closed=false,attempt=0;
  const clamp=ms=>Math.max(0,Math.min(duration,Math.round(ms)));
  const show=()=>paint({position,duration,state});
  const running=()=>state==='playing'||state==='loading';
  function stopTimers(){
    scheduler.cancelAnimationFrame(frame);
    scheduler.clearTimeout(timer);
  }
  function finish(){
    stopTimers();attempt++;position=duration;state='ended';media.pause();show();
  }
  function fail(){
    if(closed||state==='error')return;
    stopTimers();attempt++;state='error';media.pause();show();
  }
  function update(){
    if(closed||!running()||media.seeking||media.readyState<1)return;
    const at=media.currentTime*1000;
    if(Math.round(at)>=end){finish();return}
    if(at<start-1){media.currentTime=(start+position)/1000;return}
    position=clamp(at-start);show();
  }
  function tick(){
    update();
    if(!closed&&state==='playing')frame=scheduler.requestAnimationFrame(tick);
  }
  // requestAnimationFrame may be suspended when the tab is in the background.
  function arm(){
    scheduler.clearTimeout(timer);
    if(!closed&&state==='playing')timer=scheduler.setTimeout(()=>{update();arm()},Math.max(25,duration-position));
  }
  function seek(ms){
    if(closed||state==='error')return;
    position=clamp(ms);
    if(position===duration){finish();return}
    if(state==='ended')state='paused';
    media.currentTime=(start+position)/1000;show();arm();
  }
  async function play(ms=position){
    if(closed||state==='error')return;
    const id=++attempt;
    state='loading';
    try{seek(ms>=duration?0:ms);await media.play()}
    catch{if(!closed&&attempt===id)fail()}
  }
  function pause(){
    if(!running()||closed)return;
    stopTimers();attempt++;state='paused';media.pause();show();
  }
  media.onplaying=()=>{
    if(!running()||closed||media.paused)return;
    stopTimers();state='playing';tick();arm();
  };
  media.onwaiting=()=>{if(running()&&!closed){stopTimers();state='loading';show()}};
  media.onpause=()=>{if(media.paused&&!media.ended)pause()};
  media.onseeked=media.ontimeupdate=update;
  media.onended=()=>{if(!closed&&running())media.currentTime*1000+5>=end?finish():fail()};
  media.onerror=fail;
  function close(){
    closed=true;attempt++;stopTimers();
    media.onplaying=media.onwaiting=media.onpause=media.onseeked=media.ontimeupdate=media.onended=media.onerror=null;
    media.pause();media.removeAttribute('src');media.load();
  }
  return {play,seek,close,toggle:()=>running()?pause():play()};
}
if(typeof module!=='undefined')module.exports={clipTransport};
