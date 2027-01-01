import {defineTool} from '@deepseek-ai/dsh-tools';
import hub from './miliastra.js';

export const name='bgmhub-miliastra';
export const inject=['tools'];
export function apply(ctx){
  const call=hub.createService();
  for(const {name,description,inputSchema:s} of hub.tools){
    const parameters={};
    for(const [key,field] of Object.entries(s.properties)){
      const type=field.type==='array'?'json':field.type;
      parameters[key]={type,description:field.description};
      if(field.enum)parameters[key].enum=[...field.enum];
      if(s.required.includes(key))parameters[key].required=true;
    }
    ctx.tools.register(defineTool({name,description,parameters,timeoutMs:35000,
      output:{schema:{type:'json'},render:(_,value)=>[{type:'text',text:JSON.stringify(value)}]},
      isConcurrencySafe:()=>true,
      async execute(input,exec){
        exec?.signal?.throwIfAborted();
        const args={...input};
        if(typeof args.phases==='string')args.phases=JSON.parse(args.phases);
        const result=await call(name,args);
        exec?.signal?.throwIfAborted();
        return result;
      }
    }));
  }
}
