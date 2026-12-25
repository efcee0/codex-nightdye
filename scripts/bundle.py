"""Build a lean npm installer and a GitHub source ZIP from the same checkout."""
import json
import pathlib
import subprocess
import zipfile

root = pathlib.Path(__file__).resolve().parents[1]
dist = root / 'dist'
dist.mkdir(exist_ok=True)
[package] = json.loads(subprocess.check_output(
    ['npm', 'pack', '--json', '--offline', '--pack-destination', str(dist)], cwd=root))
name = pathlib.Path(package['filename']).stem
archive = dist / (name + '-source.zip')

# Explicit inclusions keep local launchers, reference images and compiled
# binaries out of the archive, even when building outside a Git checkout.
files = {entry['path'] for entry in package['files']}
files.update(['.github/workflows/test.yml', '.github/Nightdye.gif', '.github/Pinwheel.png', '.github/Studio.png', '.gitignore', 'scripts/bundle.py'])
for pattern in ['tests/*.cjs', 'tests/*.py']:
    files.update(str(p.relative_to(root)) for p in root.glob(pattern))

with zipfile.ZipFile(archive, 'w', compression=zipfile.ZIP_DEFLATED) as output:
    for filename in sorted(files):
        source = root / filename
        if source.is_symlink() or not source.is_file():
            raise ValueError('Expected a regular file at ' + filename)
        output.write(source, name + '/' + filename)
print(dist / package['filename'])
print(archive)
