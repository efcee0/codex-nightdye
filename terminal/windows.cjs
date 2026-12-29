'use strict';
const fs = require('node:fs');
const path = require('node:path').win32;

function isFile(file) {
  try { return fs.statSync(file).isFile(); }
  catch { return false; }
}

// Respect PATH order. Run the npm entry point with Node instead of passing
// prompts through cmd.exe or recursively invoking the PowerShell function.
function findCodex(search, exists = isFile) {
  for (const part of search.split(';')) {
    const dir = part.replace(/^"(.*)"$/, '$1');
    if (!path.isAbsolute(dir)) continue;
    const exe = path.join(dir, 'codex.exe');
    if (exists(exe)) return {file:exe, prefix:[]};
    if (!['codex.cmd', 'codex.ps1'].some(name => exists(path.join(dir, name)))) continue;
    const modules = path.basename(dir).toLowerCase() === '.bin'
      ? path.dirname(dir) : path.join(dir, 'node_modules');
    const script = path.join(modules, '@openai', 'codex', 'bin', 'codex.js');
    if (exists(script)) return {file:process.execPath, prefix:[script]};
  }
  throw Error('Could not find codex.exe or an npm installation of @openai/codex on PATH.');
}

// Use ConPTY's command-line form. Literal enclosing quotes in a prompt are
// data, even when the prompt contains whitespace. Escape for CreateProcess.
function quote(arg) {
  return '"' + arg.replace(/(\\*)("|$)/g, (_, slashes, end) =>
    slashes.repeat(2) + (end ? '\\"' : '')) + '"';
}

function binding(arch = process.arch, load = require) {
  if (arch !== 'x64' && arch !== 'arm64') {
    throw Error('Live Windows sessions require x64 or Arm64 Node.js.');
  }
  try { return load('@lydell/node-pty-win32-' + arch); }
  catch (error) {
    throw Error('Windows terminal support is unavailable. Reinstall Nightdye with npm --include=optional. ' +
      error.message.split('\n')[0]);
  }
}

function prepare() {
  const {file, prefix} = findCodex(process.env.PATH || '');
  const pty = binding();
  return (args, options) => pty.spawn(file, [...prefix, ...args].map(quote).join(' '), options);
}

// The PowerShell wrapper checks availability before intercepting codex.
if (require.main === module) {
  try { prepare(); }
  catch { process.exitCode = 1; }
}
module.exports = {prepare, findCodex, quote, binding};
