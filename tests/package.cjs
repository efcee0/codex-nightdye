'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {version} = require('../package.json');

const root = path.resolve(__dirname, '..');
const windows = process.platform === 'win32';
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nightdye package-'));
const env = {
  PATH:process.env.PATH, HOME:home, TMPDIR:home, TMP:home, TEMP:home,
  USERPROFILE:home, APPDATA:path.join(home, 'roaming'), LOCALAPPDATA:path.join(home, 'local'),
  SystemRoot:process.env.SystemRoot, ComSpec:process.env.ComSpec, PATHEXT:process.env.PATHEXT,
  npm_config_offline:'true', npm_config_cache:path.join(home, 'npm-cache'),
  XDG_CONFIG_HOME:path.join(home, 'config'), XDG_CACHE_HOME:path.join(home, 'cache'),
  CC:path.join(home, 'missing-compiler')
};
const run = (file, args, cwd = home) => execFileSync(file, args, {cwd, env, encoding:'utf8'});
// Run npm's JS entry point directly. npm.cmd needs a shell, which would
// reinterpret paths containing spaces or metacharacters.
const npmCli = process.env.npm_execpath || (windows &&
  path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'));
const npm = (args, cwd) => npmCli ? run(process.execPath, [npmCli, ...args], cwd) : run('npm', args, cwd);
try {
  const [pkg] = JSON.parse(npm(['pack', '--json', '--pack-destination', home], root));
  const files = pkg.files.map(entry => entry.path);
  const source = (dir, ext) => fs.readdirSync(path.join(root, dir))
    .filter(name => name.endsWith(ext)).map(name => dir + '/' + name);
  assert.deepEqual(files.sort(), [
    'LICENSE', 'README.md', 'package.json', 'nightdye', 'terminal/auto.zsh', 'terminal/auto.ps1', 'terminal/pty.c',
    'terminal/vendor/xterm-headless.js', 'terminal/vendor/xterm-LICENSE.txt',
    'terminal/vendor/addon-unicode11.js', 'terminal/vendor/addon-unicode11-LICENSE.txt',
    ...source('terminal', '.cjs'), 'terminal/presets.json'
  ].sort(), 'Ship only source, bundled libraries, notices and themes');

  const prefix = path.join(home, 'prefix');
  npm(['install', '--global', '--prefix', prefix, '--offline', '--omit=optional', '--no-audit', '--no-fund',
    path.join(home, pkg.filename)]);
  const bin = path.join(prefix, 'bin', 'nightdye');
  if (windows) {
    for (const shim of ['nightdye', 'nightdye.cmd', 'nightdye.ps1']) {
      assert(fs.statSync(path.join(prefix, shim)).isFile());
    }
  } else {
    assert(fs.lstatSync(bin).isSymbolicLink());
    assert.deepEqual(fs.readdirSync(path.dirname(bin)), ['nightdye']);
  }
  // Keep the temporary path out of the command line. All arguments are fixed below.
  const cli = args => windows
    ? run(env.ComSpec, ['/d', '/c', '.\\nightdye.cmd', ...args], prefix)
    : run(bin, args);
  assert.equal(pkg.name, 'codex-nightdye');
  assert.match(cli(['--help']), /Nightdye/i);
  assert(cli(['--version']).includes(version));
  cli(['generate', 'ocean', '--seed', 'test']);
  cli(['use', 'ocean']);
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
