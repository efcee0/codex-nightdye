'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {spawnSync} = require('node:child_process');

// Compile only for live sessions. A global npm installation may be read-only.
function ensurePty(force = false) {
  const {platform, arch} = process;
  if (platform !== 'darwin' && platform !== 'linux') {
    throw Error('Live Nightdye sessions require macOS or Linux.');
  }
  const source = path.join(__dirname, 'pty.c');
  const flags = ['-std=gnu11', '-O2', '-Wall', '-Wextra'];
  const libs = platform === 'linux' ? ['-lutil'] : [];
  const version = createHash('sha256').update(fs.readFileSync(source))
    .update(JSON.stringify([flags, libs])).digest('hex').slice(0, 16);
  const home = process.env.XDG_CACHE_HOME;
  const cache = path.join(home && path.isAbsolute(home) ? home : path.join(os.homedir(), '.cache'), 'nightdye');
  const binary = path.join(cache, `pty-${platform}-${arch}-${version}`);
  fs.mkdirSync(cache, {recursive:true, mode:0o700});
  const dir = fs.lstatSync(cache);
  if (!dir.isDirectory() || dir.uid !== process.geteuid() || (dir.mode & 0o022)) {
    throw Error(`Use a private XDG_CACHE_HOME. Unsafe Nightdye cache directory: ${cache}`);
  }
  const existing = fs.lstatSync(binary, {throwIfNoEntry:false});
  if (!force && existing?.isFile() && existing.uid === dir.uid &&
      !(existing.mode & 0o022) && (existing.mode & 0o100)) return binary;

  // Two terminals can launch for the first time together. Publish only a
  // complete executable, with an atomic rename on the same filesystem.
  const temp = fs.mkdtempSync(path.join(cache, 'build-'));
  try {
    const output = path.join(temp, 'pty');
    const compiler = process.env.CC || 'cc';
    const result = spawnSync(compiler, [...flags, source, '-o', output, ...libs], {encoding:'utf8'});
    if (result.status !== 0) {
      const hint = platform === 'darwin' ? 'Install the Xcode Command Line Tools (xcode-select --install).'
        : 'Install a C compiler and libc development headers (e.g. build-essential on Debian or Ubuntu).';
      const detail = result.error?.message || result.stderr?.trim() || `${compiler} exited with ${result.signal || result.status}`;
      throw Error(`Could not build the Nightdye PTY helper. ${hint}\n${detail}`);
    }
    fs.chmodSync(output, 0o700);
    fs.renameSync(output, binary);
    return binary;
  } finally {
    fs.rmSync(temp, {recursive:true, force:true});
  }
}

const rc = path.join(process.env.ZDOTDIR || os.homedir(), '.zshrc');
const entry = path.join(__dirname, 'auto.zsh');

function shellBlock(name, launcher) {
  const quoted = "'" + launcher.replaceAll("'", "'\\''") + "'";
  return [
    '# >>> ' + name + ' for Codex >>>',
    'function codex {',
    '  local launcher=' + quoted,
    '  if [[ -o interactive && -t 0 && -t 1 && ${TERM:-} != dumb && ${TERM_PROGRAM:-} != ' + name + ' && -x "$launcher" ]]; then',
    '    "$launcher" "$@"',
    '  else',
    '    command codex "$@"',
    '  fi',
    '}',
    '# <<< ' + name + ' for Codex <<<',
    ''
  ].join('\n');
}

// Only migrate an exact 0.1.3 block from this checkout or the previous npm
// package at the same prefix. The old launcher may already be uninstalled.
function installedBlock(original, block) {
  const markers = original.match(/# (?:>>>|<<<) (?:Nightdye|Afterglow) for Codex/g);
  if (!markers) return;
  const candidates = [block, shellBlock('Afterglow', entry)];
  const modules = path.resolve(__dirname, '../..');
  if (path.basename(modules) === 'node_modules') {
    candidates.push(shellBlock('Afterglow', path.join(modules, 'codex-afterglow', 'terminal', 'auto.zsh')));
  }
  const match = candidates.find(candidate => ('\n' + original).includes('\n' + candidate));
  if (markers.length !== 2 || !match) {
    throw Error('Edited, relocated or duplicate Codex startup block in ' + rc + '. No changes made.');
  }
  return match;
}

function install(remove = false) {
  if (process.platform === 'win32') return require('./powershell.cjs').install(remove);
  const original = fs.existsSync(rc) ? fs.readFileSync(rc, 'utf8') : '';
  const block = shellBlock('Nightdye', entry);
  const current = installedBlock(original, block);
  if (!remove) {
    for (const filename of ['auto.zsh', '../nightdye']) {
      fs.accessSync(path.join(__dirname, filename), fs.constants.X_OK);
    }
    const other = current ? original.replace(current, '') : original;
    if (/(^|\n)\s*(?:alias\s+codex=|function\s+codex\b|codex\s*\(\s*\))/.test(other)) {
      throw Error('A codex function or alias already exists in ' + rc + '. No changes made.');
    }
  }
  const hint = ' Open a new terminal tab and run codex. Press Ctrl-G for controls.';
  if (remove ? current !== block : current === block) {
    console.log(remove ? 'Nightdye is already disabled.' : 'Nightdye is already enabled.' + hint);
    return;
  }
  const addition = (original && !original.endsWith('\n') ? '\n' : '') + block;
  const updated = current ? original.replace(current, () => remove ? '' : block) : original + addition;
  const check = spawnSync('/bin/zsh', ['-fn'], {input:updated, encoding:'utf8'});
  if (check.error) throw Error('Automatic startup requires /bin/zsh. No changes made. ' + check.error.message);
  if (check.status !== 0) throw Error('Shell syntax check failed. No changes made. ' + check.stderr);

  // Append on installation, preserving the original file and its metadata.
  if (!current) fs.appendFileSync(rc, addition, {mode:0o600});
  else fs.writeFileSync(rc, updated, 'utf8');
  if (fs.readFileSync(rc, 'utf8') !== updated) throw Error('Could not verify ' + rc);
  console.log(remove ? 'Nightdye disabled for new zsh sessions.' :
    'Nightdye enabled.' + hint);
}

module.exports = {ensurePty, install};
