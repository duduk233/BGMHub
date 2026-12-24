/* Keep 7.3 JSON, numeric ordering, exported evidence and scene links compatible. */
'use strict';
const BgmSearch=(()=>{
  const core=typeof module==='undefined'?BgmCore:require('../../core/search.js');
  const idOf=t=>t.bgm_id;
  const validId=id=>/^[1-9]\d*$/.test(id);
  const disputes=t=>(t.audit??[]).filter(p=>p.protocol==='midpoint'&&t.review?.length)
    .map(p=>({clip:p.clip,start_ms:p.start_ms,end_ms:p.end_ms,fields:t.review}));
  function external(hit){
    if(!hit)return hit;
    const {id,joins,...rest}=hit;
    // v3 attached join diagnostics after the two reserved playback keys.
    return {bgm_id:id,...rest,game_range:null,node_params:null,...(joins?{joins}:{})};
  }
  function prepare(doc){
    // Some early indexes have a partial dictionary. Infer only the v3 field conventions.
    const tags=new Map(doc.spec.tags.map(tag=>[tag.id,tag]));
    const spec={...doc.spec,sourceFields:['category','album','region','subregion','quest','event','usage'],
      tags:doc.fields.map(id=>{
        const tag=tags.get(id)??{id,use:id==='perception.能量'?'energy':id.split('.')[0]};
        return id.startsWith('fit.')?{...tag,preferenceOnly:true}:tag;
      })};
    const api=core.prepare({...doc,spec},{idOf,validId,disputes});
    const explain=q=>{
      const result=api.explain(q);
      return {...result,hits:result.hits.map(external)};
    };
    return {...api,explain,find:q=>explain(q).hits,evaluate:(...args)=>external(api.evaluate(...args)),
      describe:hit=>{
        const {bgm_id,...rest}=hit;
        const {id,...details}=api.describe({id:bgm_id,...rest});
        return {bgm_id:id,...details};
      }};
  }
  return {...core,prepare};
})();
if(typeof module!=='undefined')module.exports=BgmSearch;
