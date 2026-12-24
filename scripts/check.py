"""Checks for a standalone source tree. No music, network or private indexes needed."""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit
from skill_site import skill_files

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / 'scripts/public-files.txt'


def public_sources():
    names = MANIFEST.read_text(encoding='utf8').splitlines()
    if names != sorted(set(names)):
        raise ValueError('The release manifest must be sorted and unique')
    sources = {}
    for name in names:
        rel = PurePosixPath(name)
        path = ROOT / name
        if (not re.fullmatch(r'[a-zA-Z0-9_./-]+', name) or rel.is_absolute()
                or '..' in rel.parts or rel.as_posix() != name or path.resolve() != path
                or not path.is_file()):
            raise ValueError(f'Invalid release path: {name}')
        if name in ('docs/preview.png', 'docs/stitch-card.png'):
            image = path.read_bytes()
            if not image.startswith(b'\x89PNG\r\n\x1a\n') or len(image) > 1024 * 1024:
                raise ValueError('Expected a PNG preview under 1 MiB')
            sources[name] = image
            continue
        text = path.read_text(encoding='utf8')
        if '\0' in text or re.search(r'(?:[A-Za-z]:[\\/]Users[\\/]|/(?:home|Users)/)[^/\\\s]+', text):
            raise ValueError(f'Binary content or personal path in {name}')
        if name.endswith('.json'):
            json.loads(text)
        sources[name] = text.encode('utf8')
    return sources


def check_links(sources):
    count = 0
    for name, data in sources.items():
        if not name.endswith('.md'):
            continue
        for href in re.findall(r'\]\(([^)]+)\)', data.decode('utf8')):
            url = urlsplit(href)
            if url.scheme in ('http', 'https', 'mailto') or not url.path:
                continue
            target = ((ROOT / name).parent / unquote(url.path)).resolve().relative_to(ROOT).as_posix()
            if target not in sources and not any(p.startswith(target + '/') for p in sources):
                raise ValueError(f'Link outside the published files: {name} → {href}')
            count += 1
    return count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tracked', action='store_true', help='require exact agreement with the Git index')
    args = parser.parse_args()
    sources = public_sources()
    if skill_files()['SKILL.md'].encode() != sources['skills/bgmhub-miliastra/SKILL.md']:
        raise ValueError('Website and npm Skill differ')
    version = sources['VERSION'].decode('ascii').strip()
    package = json.loads(sources['package.json'])
    if package['version'] != version or not sources['CHANGELOG.md'].decode().startswith(f'# 更新记录\n\n## {version} '):
        raise ValueError('VERSION, package.json and CHANGELOG must agree')
    for name in ['README.md', 'integrations/README.md', 'skills/bgmhub-miliastra/SKILL.md']:
        pins = re.findall(re.escape(package['name']) + r'@([\d.]+)', sources[name].decode())
        if set(pins) != {version}:
            raise ValueError(f'Incorrect npm version in {name}')
    if args.tracked:
        index = subprocess.check_output(['git', 'ls-files', '-z'], cwd=ROOT)
        tracked = set(index.decode('utf8').split('\0')) - {''}
        if tracked != set(sources):
            raise ValueError(f'Git and public manifest differ: {sorted(tracked ^ set(sources))}')
    print(f'{len(sources)} files, {check_links(sources)} local links', flush=True)
    for name in sources:
        if name.endswith(('.js','.mjs')):
            subprocess.run(['node', '--check', name], cwd=ROOT, check=True)
    tests = [n for n in sources if n.startswith('tests/test_') and n.endswith('.js')]
    if set(package['scripts']['test'].split()[2:]) != set(tests):
        raise ValueError('npm test must cover all public Node tests')
    subprocess.run(['node', '--test', *tests], cwd=ROOT, check=True)
    subprocess.run([sys.executable, '-X', 'utf8', '-m', 'unittest', 'discover', '-s', 'tests'],
                   cwd=ROOT, check=True)


if __name__ == '__main__':
    main()
