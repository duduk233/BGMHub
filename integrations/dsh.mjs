import {defineTool} from '@deepseek-ai/dsh-tools';
import hub from './miliastra.js';

export const name='bgmhub-miliastra';
export const inject=['tools'];
export function apply(ctx){
  const call=hub.createService();
  for(const {name,description,inputSchema:s} of hub.tools){
    const parameters={};
    for(const [key,field] of Object.entries(s.properties)){
      const type=field.type==='array'?'json':field.type==='integer'?'number':field.type;
      parameters[key]={type,description:field.description};
      if(s.required.includes(key))parameters[key].required=true;
    }
    ctx.tools.register(defineTool({name,description,parameters,timeoutMs:35000,
      output:{schema:{type:'json'},render:(_,value)=>[{type:'text',text:JSON.stringify(value)}]},
      isConcurrencySafe:()=>true,
      async execute(input){
        const args={...input};
        if(typeof args.phases==='string')args.phases=JSON.parse(args.phases);
        return call(name,args);
      }
    }));
  }
}
