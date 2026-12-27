"""BGMHub · 从本地音乐目录生成 bgmhub.json 和离线选曲页 bgmhub.html。"""
import argparse
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

if __package__:
    from .libraries.local.catalog import DEFAULT_SPEC,catalog,fingerprint,read
    from .web.render import HUB,render
else:
    from libraries.local.catalog import DEFAULT_SPEC,catalog,fingerprint,read
    from web.render import HUB,render


def publish(path,data):
    temp=NamedTemporaryFile(dir=path.parent,delete=False)
    try:
        with temp:
            temp.write(data.encode('utf8'))
        os.replace(temp.name,path)
    finally:
        Path(temp.name).unlink(missing_ok=True)


def build(root,spec=DEFAULT_SPEC,*,collections=(),examples=None):
    root=root.resolve(strict=True)
    manifest,page=root/'bgmhub.json',root/'bgmhub.html'
    previous=read(manifest) if manifest.exists() else None
    if manifest.exists() and (not isinstance(previous,dict) or previous.get('info',{}).get('format')!='bgmhub-local-1'):
        raise ValueError(f'保留已有文件：{manifest}')
    marker='<!-- BGMHub local -->\n'
    if page.exists() and not page.read_text(encoding='utf8').startswith(marker):
        raise ValueError(f'保留已有文件：{page}')
    if previous and previous['info'].get('fingerprint')!=fingerprint(previous['spec'],previous['tracks']):
        raise ValueError(f'索引已被改动，请先备份并移走：{manifest}')
    cache={t['sha256']:t for t in previous['tracks']} if previous else {}
    doc=catalog(root,spec,cache)
    data,html=render(doc,HUB/'libraries/local',examples,audio_prefix='./',collections=collections,current=root.name)
    publish(manifest,data)
    publish(page,marker+html)
    return doc['info']


def demo(path):
    doc=read(HUB/'examples/library.json')
    scenes=[{'name':'紧张转平静','request':read(HUB/'examples/query.json')}]
    _,html=render(doc,HUB/'examples',scenes,audio_prefix='./')
    with path.open('x',encoding='utf8',newline='\n') as file:
        file.write(html)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path,nargs='?',help='已获授权的音乐目录（递归扫描）')
    parser.add_argument('--spec',type=Path,help='替换默认标签词表的 JSON 文件')
    parser.add_argument('--collections',nargs='+',metavar='目录名',help='在页面顶部列出同级曲库目录，包含当前目录，按给定顺序显示')
    parser.add_argument('--demo',type=Path,nargs='?',const=Path('bgmhub-demo.html'),metavar='HTML',
                        help='生成无音频示例页，无需 FFmpeg。默认写入当前目录，拒绝覆盖')
    args=parser.parse_args()
    if args.demo and (args.directory or args.spec or args.collections):
        parser.error('--demo 不能和音乐目录、--spec 或 --collections 一起使用')
    try:
        if args.demo:
            demo(args.demo)
            print(args.demo.resolve())
        elif args.directory:
            print(json.dumps(build(args.directory,args.spec or DEFAULT_SPEC,collections=args.collections),ensure_ascii=False))
        else:
            parser.error('请指定音乐目录或 --demo')
    except (OSError,ValueError,KeyError,TypeError) as exc:
        parser.exit(1,f'BGMHub: {exc}\n')


if __name__=='__main__':
    main()
