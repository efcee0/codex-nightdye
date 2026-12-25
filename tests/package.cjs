'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {version} = require('../package.json');

const root = path.resolve(__dirname, '..');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nightdye package-'));
const env = {
  PATH:process.env.PATH, HOME:home, TMPDIR:home, npm_config_offline:'true',
  XDG_CONFIG_HOME:path.join(home, 'config'), XDG_CACHE_HOME:path.join(home, 'cache'),
  CC:path.join(home, 'missing-compiler')
};
const run = (file, args, cwd = home) => execFileSync(file, args, {cwd, env, encoding:'utf8'});
try {
  const [pkg] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', home], root));
  const files = pkg.files.map(entry => entry.path);
  const source = (dir, ext) => fs.readdirSync(path.join(root, dir))
    .filter(name => name.endsWith(ext)).map(name => dir + '/' + name);
  assert.deepEqual(files.sort(), [
    'LICENSE', 'README.md', 'package.json', 'nightdye', 'terminal/auto.zsh', 'terminal/pty.c',
    'terminal/vendor/xterm-headless.js', 'terminal/vendor/xterm-LICENSE.txt',
    'terminal/vendor/addon-unicode11.js', 'terminal/vendor/addon-unicode11-LICENSE.txt',
    ...source('terminal', '.cjs'), 'terminal/presets.json'
  ].sort(), 'Ship only source, bundled libraries, notices and themes');

  const prefix = path.join(home, 'prefix');
  run('npm', ['install', '--global', '--prefix', prefix, '--offline', '--no-audit', '--no-fund',
    path.join(home, pkg.filename)]);
  const bin = path.join(prefix, 'bin', 'nightdye');
  assert(fs.lstatSync(bin).isSymbolicLink());
  assert.deepEqual(fs.readdirSync(path.dirname(bin)), ['nightdye']);
  assert.equal(pkg.name, 'codex-nightdye');
  assert.match(run(bin, ['--help']), /Nightdye/i);
  assert(run(bin, ['--version']).includes(version));
  run(bin, ['generate', 'ocean', '--seed', 'test']);
  run(bin, ['use', 'ocean']);
  const config = path.join(env.XDG_CONFIG_HOME, 'nightdye');
  const theme = JSON.parse(fs.readFileSync(path.join(config, 'themes/ocean.json'), 'utf8'));
  assert.equal(theme.seed, 'test');
  assert.equal(fs.readFileSync(path.join(config, 'active-theme'), 'utf8').trim(), 'ocean');
  assert(!fs.existsSync(path.join(env.XDG_CACHE_HOME, 'nightdye')), 'Unexpected PTY build');
  assert(!fs.existsSync(path.join(home, '.zshrc')), 'Unexpected shell changes');
  console.log('PASS  Package contents, offline global install and theme management without a compiler');
} finally {
  fs.rmSync(home, {recursive:true, force:true});
}
