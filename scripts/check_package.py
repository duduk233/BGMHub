"""Audit a supplied release TGZ or a fresh npm pack, then start the extracted MCP offline."""
import argparse
import hashlib
import json
import shutil
import subprocess
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory

from check import ROOT, public_sources


def verify(output, artifact=None):
    sources = public_sources()
    pkg = json.loads(sources['package.json'])
    version = sources['VERSION'].decode().strip()
    allowed = set(pkg['files']) | {'README.md', 'LICENSE', 'package.json'}
    if pkg['version'] != version or not allowed <= sources.keys():
        raise ValueError('Review npm manifest and version')
    patch = pkg.get('dsh', {}).get('bundle', {}).get('patch')
    if not patch or patch != pkg['exports'].get('./cordis.patch.yml') or patch.removeprefix('./') not in allowed:
        raise ValueError('DSH requires dsh.bundle.patch pointing to the packaged Cordis patch')
    dsh_engine = pkg.get('engines', {}).get('dsh')
    if dsh_engine != '>=0.1.5-rc.3':
        raise ValueError('DSH requires engines.dsh = ">=0.1.5-rc.3"')
    if pkg.get('dsh', {}).get('client', {}).get('platform') != 'web':
        raise ValueError('DSH client entry must declare dsh.client.platform = "web"')
    for key in ('.', './client', './skill', './cordis.patch.yml'):
        target = pkg['exports'].get(key)
        if not isinstance(target, str) or target.removeprefix('./') not in allowed:
            raise ValueError(f'DSH export {key} must point to a packaged file')
    peers = pkg.get('peerDependencies', {})
    peer_meta = pkg.get('peerDependenciesMeta', {})
    if peers.get('@deepseek-ai/cordis') != '>=4.0.1':
        raise ValueError('peerDependencies["@deepseek-ai/cordis"] must be ">=4.0.1"')
    if peers.get('@deepseek-ai/dsh-tools') != '>=0.1.5-rc.3':
        raise ValueError('peerDependencies["@deepseek-ai/dsh-tools"] must be ">=0.1.5-rc.3"')
    for peer in ('@deepseek-ai/cordis', '@deepseek-ai/dsh-tools'):
        if peer_meta.get(peer, {}).get('optional') is not True:
            raise ValueError(f'peerDependenciesMeta["{peer}"].optional must be true for standalone CLI/MCP')
    if set(pkg['scripts']) - {'check', 'test', 'release:check'}:
        raise ValueError('Unexpected npm scripts; review lifecycle hooks before release')
    with TemporaryDirectory(prefix='bgmhub-package-') as folder:
        work = Path(folder)
        tgz = work / f"{pkg['name']}-{version}.tgz"
        if artifact is None:
            npm = shutil.which('npm.cmd') or shutil.which('npm')
            if not npm:
                raise RuntimeError('npm is required')
            subprocess.run([npm, 'pack', '--ignore-scripts', '--silent', '--pack-destination', folder],
                           cwd=ROOT, check=True)
        else:
            if artifact.name != tgz.name:
                raise ValueError(f'Expected {tgz.name}')
            shutil.copyfile(artifact, tgz)
        with tarfile.open(tgz, 'r:gz') as archive:
            remaining = allowed.copy()
            for member in archive:
                name = member.name.removeprefix('package/')
                if (not member.isfile() or name not in remaining or member.name != 'package/' + name
                        or member.size != len(sources[name])):
                    raise ValueError(f'Unexpected npm file: {member.name}')
                remaining.remove(name)
                content = archive.extractfile(member).read()
                if content != sources[name]:
                    raise ValueError(f'Unexpected package content: {name}')
                path = work / 'package' / name
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(content)
            if remaining:
                raise ValueError(f'Missing files: {sorted(remaining)}')
        cli = ['node', str(work / 'package' / pkg['bin']['bgmhub-miliastra'])]
        if subprocess.check_output(cli + ['--version'], cwd=folder).decode().strip() != version:
            raise ValueError('CLI version mismatch')
        request = b'{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n'
        reply = json.loads(subprocess.check_output(cli, cwd=folder, input=request, timeout=10))
        names = {item['name'] for item in reply['result']['tools']}
        if names != {'bgmhub_schema', 'bgmhub_search', 'bgmhub_segments', 'bgmhub_stitch'}:
            raise ValueError(f'MCP tool list changed: {names}')
        data = tgz.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    output.mkdir(parents=True, exist_ok=True)
    for name, payload in [(tgz.name, data), (tgz.name + '.sha256', f'{digest}  {tgz.name}\n'.encode())]:
        dest = output / name
        if dest.exists() and dest.read_bytes() == payload:
            continue
        with dest.open('xb') as file:
            file.write(payload)
    print(f'{len(allowed)} verified npm files, {len(names)} MCP tools, SHA-256 {digest}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'dist')
    parser.add_argument('--artifact', type=Path, help='verify a prebuilt release tarball against this source tree')
    args = parser.parse_args()
    verify(args.out, args.artifact)
