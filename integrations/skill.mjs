import {readFileSync} from 'node:fs';
export const name='bgmhub-miliastra-skill';
export const inject=['skills'];
export function apply(ctx){
  const text=readFileSync(new URL('../skills/bgmhub-miliastra/SKILL.md',import.meta.url),'utf8');
  ctx.skills.register({name:'bgmhub-miliastra',source:'runtime',
    description:'千星奇域找歌、剧情配乐。多阶段默认用 bgmhub_stitch 跨曲选段，同一首连续播放用 bgmhub_search。推荐前比较各候选的 AI 听感与剧情。',
    content:text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,'')});
}
