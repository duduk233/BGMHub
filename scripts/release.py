"""Create a deterministic, allowlisted candidate ZIP and test the extracted copy."""
import argparse
import hashlib
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo

from check import ROOT, public_sources


def run(folder, *args):
    subprocess.run([sys.executable, '-X', 'utf8', *args], cwd=folder, check=True)


def release(destination):
    sources = public_sources()
    version = sources['VERSION'].decode('ascii').strip()
    if not re.fullmatch(r'\d+\.\d+\.\d+(?:-rc\.\d+)?', version):
        raise ValueError('Unexpected VERSION')
    name = f'BGMHub-{version}.zip'
    with TemporaryDirectory(prefix='bgmhub-build-') as tmp:
        work = Path(tmp)
        stage = work / 'stage'
        for rel, data in sources.items():
            target = stage / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        # Build the preview using only staged files. Never package a local HTML export.
        demo = 'examples/demo.html'
        run(stage, 'index_local.py', '--demo', demo)
        sources[demo] = (stage / demo).read_bytes()
        archive = work / name
        with ZipFile(archive, 'x') as bundle:
            for rel, data in sorted(sources.items()):
                item = ZipInfo(f'BGMHub/{rel}', (1980, 1, 1, 0, 0, 0))
                item.create_system = 3
                item.external_attr = 0o100644 << 16
                bundle.writestr(item, data)
        unpacked = work / f'clean checkout {version}'
        with ZipFile(archive) as bundle:
            if bundle.testzip() is not None:
                raise ValueError('ZIP verification failed')
            bundle.extractall(unpacked)
        run(unpacked / 'BGMHub', 'scripts/check.py')
        payload = archive.read_bytes()
    digest = hashlib.sha256(payload).hexdigest()
    destination.mkdir(parents=True, exist_ok=True)
    outputs = {destination / name: payload,
               destination / (name + '.sha256'): f'{digest}  {name}\n'.encode('ascii')}
    for path, data in outputs.items():
        if path.exists() and path.read_bytes() != data:
            raise FileExistsError(f'Refusing to replace a different build: {path}')
    for path, data in outputs.items():
        if not path.exists():
            with path.open('xb') as out:
                out.write(data)
    print(f'{destination / name} ({len(sources)} files)\nSHA-256: {digest}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT / 'dist', help='output directory')
    release(parser.parse_args().out)
