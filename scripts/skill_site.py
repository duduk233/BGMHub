"""Build the public single-file Agent Skill and its discovery index from the npm source."""
import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INDEX = '.well-known/agent-skills/index.json'


def skill_files():
    source = (ROOT / 'skills/bgmhub-miliastra/SKILL.md').read_text(encoding='utf8')
    match = re.match(r'^---\nname: (bgmhub-miliastra)\ndescription: ([^\n]+)\n---\n', source)
    if not match:
        raise ValueError('Review the Skill metadata before publishing')
    entry = dict(name=match[1], description=match[2], type='skill-md', url='/SKILL.md',
                 digest='sha256:' + hashlib.sha256(source.encode()).hexdigest())
    index = {'$schema': 'https://schemas.agentskills.io/discovery/0.2.0/schema.json', 'skills': [entry]}
    return {'SKILL.md': source, INDEX: json.dumps(index, ensure_ascii=False, indent=2) + '\n'}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='new directory to serve at the site root')
    out = parser.parse_args().output
    files = skill_files()
    out.mkdir(parents=True, exist_ok=False)
    for name, text in files.items():
        dest = out / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(text.encode())
