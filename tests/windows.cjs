'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {findCodex, quote, binding} = require('../terminal/windows.cjs');

test('Windows looks up native Codex in PATH order, including quoted paths', () => {
  const files = new Set(['C:\\Program Files\\Codex\\codex.exe', 'D:\\bin\\codex.exe']);
  const found = findCodex(';"C:\\Program Files\\Codex";D:\\bin', file => files.has(file));
  assert.deepEqual(found, {file:'C:\\Program Files\\Codex\\codex.exe', prefix:[]});
});

test('Windows starts the global or project npm launcher without invoking a shell', () => {
  for (const [dir, shim] of [['C:\\my npm', 'cmd'], ['C:\\my npm\\node_modules\\.bin', 'ps1']]) {
    const script = 'C:\\my npm\\node_modules\\@openai\\codex\\bin\\codex.js';
    const files = new Set([dir+'\\codex.'+shim, script, 'D:\\bin\\codex.exe']);
    assert.deepEqual(findCodex(dir+';D:\\bin', file => files.has(file)),
      {file:process.execPath, prefix:[script]});
  }
  assert.throws(() => findCodex('C:\\bin', file => file.endsWith('codex.cmd')), /Could not find/);
  assert.throws(() => findCodex(';.', () => true), /Could not find/);
});

test('Windows preserves whitespace, literal quotes and trailing backslashes', () => {
  assert.equal(quote(''), '""');
  assert.equal(quote(' '), '" "');
  assert.equal(quote('"two words"'), '"\\"two words\\""');
  assert.equal(quote('a & b | %PATH%'), '"a & b | %PATH%"');
  assert.equal(quote('C:\\space dir\\'), '"C:\\space dir\\\\"');
  assert.equal(quote('a\\"b'), '"a\\\\\\"b"');
});

test('Windows loads only the matching optional binding with helpful fallback errors', () => {
  for (const arch of ['x64','arm64']) {
    const name = binding(arch, id => id);
    assert.equal(name, '@lydell/node-pty-win32-'+arch);
    assert.ok(require('../package.json').optionalDependencies[name]);
  }
  assert.throws(() => binding('ia32'), /x64 or Arm64/);
  assert.throws(() => binding('x64', () => { throw Error('missing'); }), /--include=optional/);
});
