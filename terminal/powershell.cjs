'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const launcher = path.join(__dirname, 'auto.ps1');
const flags = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command'];

function profile() {
  // Ask the console host itself, since Documents may have been redirected.
  for (const shell of ['pwsh.exe', 'powershell.exe']) {
    const result = spawnSync(shell, [...flags,
      '[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::Write($PROFILE.CurrentUserCurrentHost)'
    ], {encoding:'utf8'});
    if (result.error?.code === 'ENOENT') continue;
    const file = result.stdout?.trim();
    if (result.status !== 0 || !file || !path.isAbsolute(file) || /[\r\n]/.test(file)) {
      throw Error('Could not locate the ' + shell + ' profile. No changes made.');
    }
    return {shell, file};
  }
  throw Error('Automatic startup requires PowerShell. No changes made.');
}

function block(entry, eol, join) {
  // Keep the block ASCII even in legacy Windows PowerShell profiles.
  const quoted = /^[ -~]+$/.test(entry) ? "'" + entry.replaceAll("'", "''") + "'" :
    "([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('" + Buffer.from(entry).toString('base64') + "')))";
  return (join ? eol : '') + [
    '# >>> Nightdye for Codex >>>' + (join ? ' (added newline)' : ''),
    'if (!(Test-Path Function:codex) -and !(Test-Path Alias:codex) -and (Test-Path -LiteralPath ' + quoted + ' -PathType Leaf)) {',
    '    . ' + quoted,
    '}',
    '# <<< Nightdye for Codex <<<',
    ''
  ].join(eol);
}

function update(original, entry, remove) {
  const eol = original.match(/\r?\n/)?.[0] || '\r\n';
  const markers = original.match(/# (?:>>>|<<<) Nightdye for Codex/gi);
  const normal = block(entry, eol, false);
  const joined = block(entry, eol, true);
  const current = ('\n' + original).includes('\n' + normal) ? normal :
    original.includes(joined) ? joined : undefined;
  if (markers && (markers.length !== 2 || !current)) {
    throw Error('Edited, relocated or duplicate Codex startup block. No changes made.');
  }
  const other = current ? original.replace(current, '') : original;
  const conflict = other.split(/[;\n]/).some(line =>
    /^\s*(?:function|filter)\s+(?:\w+:)?codex(?=[\s{(]|$)/i.test(line) ||
    /^\s*(?:set-alias|new-alias|sal|nal)\s+(?:-name\s+)?['"]?codex['"]?(?=\s|$)/i.test(line) ||
    /^\s*(?:set-item|new-item)\s+(?:-path\s+)?['"]?(?:alias|function):[\\/]?(?:global:)?codex['"]?(?=\s|$)/i.test(line));
  if (!remove && conflict) {
    throw Error('A codex function or alias already exists. No changes made.');
  }
  if (remove ? !current : current) return original;
  if (/# SIG # Begin signature block/i.test(original)) {
    throw Error('Cannot edit a signed PowerShell profile. No changes made.');
  }
  return remove ? other : original + block(entry, eol, !!original && !original.endsWith('\n'));
}

function install(remove, {shell, file} = profile(), entry = launcher) {
  const bytes = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0);
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8';
  const text = bytes.toString(encoding);
  if (text.includes('\0') || !Buffer.from(text, encoding).equals(bytes)) {
    throw Error('Unsupported PowerShell profile encoding in ' + file + '. No changes made.');
  }
  const bom = text.startsWith('\ufeff') ? '\ufeff' : '';
  const updated = bom + update(text.slice(bom.length), entry, remove);
  if (updated !== text) {
    if (!remove) fs.accessSync(entry, fs.constants.R_OK);
    // Parse without executing any of the user's startup commands.
    const check = spawnSync(shell, [...flags,
      "$ErrorActionPreference = 'Stop'; [Console]::InputEncoding = [Text.Encoding]::UTF8; " +
      '$null = [scriptblock]::Create([Console]::In.ReadToEnd())'
    ], {input:updated, encoding:'utf8'});
    if (check.status !== 0) throw Error('PowerShell syntax check failed. No changes made. ' + (check.stderr || check.error));
    if (fs.existsSync(file) ? !fs.readFileSync(file).equals(bytes) : bytes.length) {
      throw Error('PowerShell profile changed during installation. No changes made.');
    }
    fs.mkdirSync(path.dirname(file), {recursive:true});
    if (remove) fs.writeFileSync(file, updated, encoding);
    else fs.appendFileSync(file, updated.slice(text.length), encoding);
    if (fs.readFileSync(file, encoding) !== updated) throw Error('Could not verify ' + file);
  }
  console.log('PowerShell profile: ' + file);
  console.log(remove ? 'Nightdye disabled for new PowerShell sessions.' :
    'Nightdye enabled. Open a new ' + shell + ' tab and run codex. Press Ctrl-G for controls.');
}

module.exports = {install, update};
