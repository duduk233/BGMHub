import {readFileSync} from 'node:fs';
export const name='bgmhub-miliastra-skill';
export const inject=['skills'];
export function apply(ctx){
  const text=readFileSync(new URL('../skills/bgmhub-miliastra/SKILL.md',import.meta.url),'utf8');
  ctx.skills.register({name:'bgmhub-miliastra',source:'runtime',
    description:'按剧情、时长和情绪转折查找千星奇域 7.3 配乐，定位原曲片段。',
    content:text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'')});
}
