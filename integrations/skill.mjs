import {readFileSync} from 'node:fs';
export const name='bgmhub-miliastra-skill';
export const inject=['skills'];
export function apply(ctx){
  const text=readFileSync(new URL('../skills/bgmhub-miliastra/SKILL.md',import.meta.url),'utf8');
  ctx.skills.register({name:'bgmhub-miliastra',source:'runtime',
    description:'千星奇域找歌、剧情配乐。多阶段默认用 bgmhub_stitch 跨曲选段，明确要求同一首连续播放时用 bgmhub_search。',
    content:text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'')});
}
