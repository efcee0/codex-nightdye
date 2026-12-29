'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {install, update} = require('../terminal/powershell.cjs');

const entry = "C:\\O'Brien [1]\\auto.ps1";
test('PowerShell installation is idempotent and preserves original text and line endings', () => {
  for (const original of ['', '# previous', '# previous\n', '# previous\r\n']) {
    const enabled = update(original, entry, false);
    assert(enabled.startsWith(original));
    assert(enabled.includes(". 'C:\\O''Brien [1]\\auto.ps1'"));
    assert.equal(update(enabled, entry, false), enabled);
    assert.equal(update(enabled, entry, true), original);
    assert.equal(update(original, entry, true), original);
  }
  const unicode = update('', 'C:\\Zoë\\auto.ps1');
  assert.match(unicode, /^[\x00-\x7f]+$/);
  assert.equal(update(unicode, 'C:\\Zoë\\auto.ps1', true), '');
});

test('PowerShell installation protects existing commands and modified profiles', () => {
  const block = update('', entry);
  for (const other of ['Function Global:Codex {}', "Set-Alias -Name 'codex' other",
    'sal CODEX test', 'New-Item Function:codex', '# SIG # Begin signature block']) {
    assert.throws(() => update(other, entry), /No changes made/);
  }
  for (const unsafe of [block + block, block.replace('auto.ps1', 'elsewhere.ps1'),
    block.replace('>>>', ''), block.replace('Alias:', 'Function:')]) {
    for (const remove of [true, false]) assert.throws(() => update(unsafe, entry, remove), /No changes made/);
  }
});

test('PowerShell loads an isolated profile and forwards arguments and pipeline input', {
  skip:process.platform !== 'win32'
}, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nightdye O'Brien "));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const shell = 'pwsh.exe';
  const file = path.join(dir, 'profile.ps1');
  const launcher = path.join(dir, 'auto.ps1');
  fs.copyFileSync(path.resolve(__dirname, '../terminal/auto.ps1'), launcher);
  fs.writeFileSync(path.join(dir, 'codex.ps1'), "($args -join ','); $input");
  const env = {...process.env, TEST_PROFILE:file};
  const run = command => execFileSync(shell, ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference = 'Stop'; $env:PATH = (Get-Location).Path; " +
    ". $env:TEST_PROFILE; (Get-Command codex).CommandType.ToString(); " + command
  ], {env, cwd:dir, encoding:'utf8'}).trim().split(/\r?\n/);
  const original = Buffer.from('\ufeff# previous configuration', 'utf16le');
  fs.writeFileSync(file, original);
  install(false, {shell, file}, launcher);
  install(false, {shell, file}, launcher);
  assert.deepEqual(run("codex resume 'a b'"), ['Function', 'resume,a b']);
  assert.deepEqual(run("'hello' | codex exec -"), ['Function', 'exec,-', 'hello']);
  install(true, {shell, file}, launcher);
  assert.deepEqual(fs.readFileSync(file), original);
  fs.writeFileSync(file, 'function unfinished {');
  assert.throws(() => install(false, {shell, file}, launcher), /syntax check failed/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'function unfinished {');
});
