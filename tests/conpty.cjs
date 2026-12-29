'use strict';
// Run Nightdye in a real outer Windows console. A small local npm-style
// Codex fixture checks the inner console without an account or API calls.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {setTimeout:wait} = require('node:timers/promises');
const {Terminal} = require('../terminal/vendor/xterm-headless.js');
const {binding, quote} = require('../terminal/windows.cjs');

function temporaryHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nightdye windows '));
  t.after(() => fs.rmSync(home, {recursive:true, force:true, maxRetries:5}));
  return home;
}

function session(t, home, bin, program, args) {
  const env = {...process.env, USERPROFILE:home, HOME:home, XDG_CONFIG_HOME:home,
    CODEX_HOME:home, XDG_CACHE_HOME:path.join(home, 'cache')};
  const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH');
  env[key] = bin+';'+env[key];
  delete env.OPENAI_API_KEY;
  delete env.CODEX_API_KEY;
  const terminal = new Terminal({cols:104, rows:32, allowProposedApi:true, logLevel:'off'});
  const pty = binding().spawn(program, args.map(quote).join(' '), {cwd:home, env, cols:104, rows:32});
  let status;
  pty.onExit(({exitCode}) => { status = exitCode; });
  pty.onData(data => terminal.write(data));
  t.after(() => {
    if (status === undefined) pty.kill();
    terminal.dispose();
  });
  async function expect(text) {
    let lines;
    for (let n=0; n<200; n++) {
      const buffer = terminal.buffer.active;
      lines = Array.from({length:terminal.rows}, (_,i) =>
        buffer.getLine(buffer.baseY+i)?.translateToString(true)).join('\n');
      if (lines.includes(text)) return;
      if (status !== undefined) break;
      await wait(50);
    }
    assert.fail('Expected '+text+' (exit '+status+')\n'+lines);
  }
  async function exited() {
    for (let i=0; i<100 && status===undefined; i++) await wait(50);
    assert.notEqual(status, undefined, 'Console did not exit');
    return status;
  }
  return {terminal, pty, expect, exited};
}

test('ConPTY runs a live session, routes controls, resizes, and returns the child status',
  {skip:process.platform !== 'win32', timeout:60000}, async t => {
    const home = temporaryHome(t);
    const entry = path.join(home, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    fs.mkdirSync(path.dirname(entry), {recursive:true});
    fs.writeFileSync(path.join(home, 'codex.cmd'), '@exit /b 99\r\n');
    const args = ['resume', 'moon & stars', 'C:\\folder name\\', '"two words"', ''];
    fs.writeFileSync(entry, [
      "const assert = require('node:assert/strict');",
      'assert.deepEqual(process.argv.slice(2), '+JSON.stringify(args)+');',
      'assert(process.stdin.isTTY && process.stdout.isTTY);',
      'process.stdin.setRawMode(true);',
      "const size = () => console.log('size_' + process.stdout.columns + '_' + process.stdout.rows);",
      "process.stdout.on('resize', size); size();",
      "let typed = ''; process.stdin.setEncoding('utf8');",
      "process.stdin.on('data', data => {",
      "  typed += data;",
      "  if (typed.includes('!')) process.exit(typed === 'café!' ? 7 : 8);",
      "});"
    ].join('\n'));
    const {terminal, pty, expect, exited} = session(t, home, home, process.execPath,
      [path.resolve(__dirname, '../nightdye'), '--', ...args]);
    await expect('size_104_31');
    await expect('Pinwheel Galaxy');
    pty.write('\x07');
    await expect('NIGHTDYE');
    pty.write('t');
    await expect('LIVE PREVIEW');
    pty.write('q');
    await expect('^G controls');
    pty.write('\x07'+'1');
    await expect('Moonlake   Idle');
    terminal.resize(117,39);
    pty.resize(117,39);
    await expect('size_117_38');
    pty.write('café!');
    assert.equal(await exited(), 7);
  });

const codexBin = process.env.NIGHTDYE_TEST_CODEX_BIN;
test('Interactive PowerShell launches the official Codex CLI with Nightdye controls',
  {skip:process.platform !== 'win32' || !codexBin, timeout:60000}, async t => {
    const home = temporaryHome(t);
    const file = path.join(home, 'profile.ps1');
    const shell = 'pwsh.exe';
    require('../terminal/powershell.cjs').install(false, {shell, file});
    const {terminal, pty, expect, exited} = session(t, home, path.resolve(codexBin), shell,
      ['-NoLogo', '-NoProfile']);
    terminal.onData(data => pty.write(data));
    await expect('PS ');
    pty.write('. .\\profile.ps1; codex --no-daemon\r');
    await expect('^G controls');
    await expect('Codex');
    pty.write('\x07t');
    await expect('LIVE PREVIEW');
    pty.write('q');
    await expect('^G controls');
    pty.write('\x03');
    await wait(500);
    pty.write('\x03');
    await expect('PS ');
    pty.write('exit 0\r');
    assert.equal(await exited(), 0);
  });
