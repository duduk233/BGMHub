import {readFileSync} from 'node:fs';
export const name='bgmhub-miliastra-skill';
export const inject=['skills'];
export function apply(ctx){
  const text=readFileSync(new URL('../skills/bgmhub-miliastra/SKILL.md',import.meta.url),'utf8');
  ctx.skills.register({name:'bgmhub-miliastra',source:'runtime',
    description:'按剧情和时长查找千星奇域 7.3 配乐，定位原曲、跨曲拼接、导出剪辑方案。',
    content:text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'')});
}
