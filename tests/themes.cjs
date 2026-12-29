'use strict';
const {test, after, afterEach} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

// Both the in-process renderer and the CLI resolve config paths at startup.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nightdye themes-'));
const config = path.join(home, 'config');
const file = path.join(home, 'theme to share.json');
process.env.XDG_CONFIG_HOME = config;
afterEach(() => {
  fs.rmSync(config, {recursive:true, force:true});
  fs.rmSync(file, {force:true});
});
after(() => fs.rmSync(home, {recursive:true, force:true}));

const {parse} = require('../terminal/cli.cjs');
const themes = require('../terminal/themes.cjs');
const {Preferences, directory} = themes;
const {slugs, names, keys} = require('../terminal/art.cjs');
const {Terminal} = require('../terminal/vendor/xterm-headless.js');
const {Display} = require('../terminal/display.cjs');
const {Studio, colourSample} = require('../terminal/studio.cjs');

const launcher = path.resolve(__dirname, '../nightdye');
const custom = {
  version:1, name:'custom', scene:'pine', seed:'north sea', brightness:0, speed:2.5, paused:true,
  colors:['#99ffed', '#a897ff', '#ffe18d'],
  ui:{accent:'#fed481', panel:'#272128', background:'#080c1a', foreground:'#faf7e1',
    muted:'#bdbdbc', added:'#a9facc', removed:'#ff7291'}
};

function cli(args, failure) {
  const result = spawnSync(process.execPath, [launcher, ...args], {
    cwd:home, encoding:'utf8', timeout:5000, env:{HOME:home, USERPROFILE:home, XDG_CONFIG_HOME:config, PATH:home}
  });
  if (result.error) throw result.error;
  assert.equal(result.status, failure ? 1 : 0, args.join(' ') + '\n' + result.stderr);
  if (failure) {
    assert.match(result.stderr, failure);
    assert.doesNotMatch(result.stderr, /ENOENT/);
    assert.equal(result.stdout, '');
  }
  return result.stdout;
}
const exported = name => JSON.parse(cli(['export', name]));

test('help works offline and shows the keys for the requested mode first', () => {
  const usage = cli(['--help']);
  assert.equal(cli(['help']), usage);
  assert.match(usage, /Ctrl-G/);
  for (const [cmd, keys] of [['preview', /C sample chat.*Q quit/],
    ['studio', /Tab next swatch.*R reset swatch/], ['generate', /X reroll.*V change terrain.*E edit/]]) {
    const output = cli([cmd, '--help']);
    assert.equal(cli(['help', cmd]), output);
    assert.match(output.split('\n')[2], keys);
    assert.doesNotMatch(output, /nightdye enable/);
  }
  assert.match(cli(['generate','-h']), /--colors/);
  assert.equal(cli(['--preview', '-h']), cli(['help', 'preview']));
  for (const cmd of ['scenes', 'themes', 'import', 'export', 'use', 'enable', 'disable']) {
    assert(cli(['help', cmd]).startsWith('nightdye ' + cmd));
  }
  cli(['help', 'missing'], /unknown command/i);
  cli(['help', 'preview', 'studio'], /usage/i);
  assert.deepEqual(parse(['--', 'resume', '--help']).args, ['resume', '--help']);
  assert(!fs.existsSync(directory));
  assert(!fs.existsSync(path.join(home, '.zshrc')));
});

test('scenes lists four featured scenes in order and --all lists all 17', () => {
  const listing = (...args) => cli(['scenes', ...args]).trim().split('\n')
    .map(line => line.trim().replace(/\s+/g, ' '));
  const featured = listing();
  assert.deepEqual(featured, ['1 moonlake Moonlake', '2 pine Ember Pine',
    '3 pinwheel Pinwheel Galaxy', '4 orion Orion Nebula']);
  const all = listing('--all');
  assert.equal(all.length, 17);
  const catalog = slugs.map((slug, i) => [keys[i].toUpperCase(), slug, names[i]].join(' '));
  assert.deepEqual(all.sort(), catalog.sort());
});

test('scenes rejects unknown flags, extra arguments and repeated --all with usage instructions', () => {
  for (const args of [['--missing'], ['extra'], ['--all', 'extra'], ['--all', '--all']]) {
    cli(['scenes', ...args], /usage: nightdye scenes/i);
  }
});

test('listing built-in themes leaves the configuration untouched', () => {
  assert.equal(directory, path.join(config, 'nightdye'));
  assert.match(cli(['themes']), /^\* default +pinwheel$/m);
  for (const name of ['lagoon', 'solstice', 'ultraviolet']) assert.equal(themes.load(name).name, name);
  assert(!fs.existsSync(directory));
});

test('Nightdye reads Afterglow designs and profiles without overwriting them', () => {
  const old = path.join(config, 'afterglow');
  const prior = path.join(old, 'profiles', 'custom.json');
  fs.mkdirSync(path.dirname(prior), {recursive:true});
  fs.mkdirSync(path.join(old, 'themes'));
  fs.writeFileSync(path.join(old, 'themes', 'custom.json'), JSON.stringify(custom));
  fs.writeFileSync(path.join(old, 'active-theme'), 'custom\n');
  fs.writeFileSync(prior, JSON.stringify({Working:{brightness:45}}));
  fs.writeFileSync(path.join(old, 'preferences.json'), JSON.stringify({Idle:{speed:1.2}}));

  assert.deepEqual(exported('custom'), custom);
  assert.equal(parse([]).defaults.theme, 'custom');
  assert.equal(new Preferences().get('Idle').speed, 1.2);
  const profile = new Preferences('custom');
  assert.equal(profile.get('Working').brightness, 45);
  assert(!fs.existsSync(directory));
  assert.throws(() => themes.save(custom), /already exists/);
  profile.save('Idle', {brightness:80});
  assert.deepEqual(new Preferences('custom').saved, {Working:{brightness:45}, Idle:{brightness:80}});
  assert.deepEqual(JSON.parse(fs.readFileSync(prior)), {Working:{brightness:45}});
  themes.save({...custom, name:'new'});
  assert.deepEqual(themes.names().slice(-2), ['custom', 'new']);
  themes.select('new');
  assert.equal(themes.active(), 'new');
  assert.equal(fs.readFileSync(path.join(old, 'active-theme'), 'utf8'), 'custom\n');
});

test('generate without a name starts in Generator with a fresh draft', () => {
  const {defaults, studioName, generating} = parse(['generate']);
  assert.equal(generating, true);
  assert.match(studioName, /^mix-[0-9a-f]{10}$/);
  assert.equal(defaults.theme, studioName);
  assert.equal(defaults.preview, true);
  assert.equal(defaults.sample, false);
  assert.equal(defaults.scene, slugs.indexOf('moonlake'));
  assert(!fs.existsSync(directory));

  themes.select('solstice');
  const draft = parse(['generate', '--seed', 'north sea', '--accent', '#81eaff']);
  const expected = themes.generate(draft.studioName, 'north sea', '#81eaff');
  assert.deepEqual(draft.defaults.landscape, themes.renderOptions(expected).landscape);
  assert.equal(draft.defaults.ui.accent, 0x81eaff);
  assert.equal(draft.defaults.scene, slugs.indexOf('moonlake'));
  assert.equal(themes.active(), 'solstice');
  assert(!fs.existsSync(themes.themesDir));
});

test('interactive generation validates all overrides before opening Generator', () => {
  const copy = parse(['generate', '--from', 'solstice', '--brightness', '0']);
  assert.equal(copy.defaults.scene, slugs.indexOf('pine'));
  assert.equal(copy.defaults.brightness, 0);
  cli(['generate', '--from', 'lagoon', '--accent', 'blue'], /accent/i);
  cli(['generate', '--scene', 'missing'], /unknown scene/i);
  cli(['generate', '--speed', '0'], /speed/i);
  cli(['generate', 'one', 'two'], /usage: nightdye generate/i);
  assert(!fs.existsSync(directory));
});

test('a seed reproduces a landscape and --from copies it with independent overrides', () => {
  for (const name of ['tide', 'twin']) cli(['generate', name, '--seed', custom.seed]);
  const tide = exported('tide');
  assert.equal(tide.scene, 'moonlake');
  assert.equal(tide.seed, custom.seed);
  assert.deepEqual(exported('twin'), {...tide, name:'twin'});
  assert.notDeepEqual(themes.generate('other', 'southern sky').colors, tide.colors);

  cli(['generate', 'custom', '--from', 'tide', '--scene', 'pine', '--colors', custom.colors.join(', '),
    '--brightness', '0', '--speed', '2.5', '--paused',
    ...Object.entries(custom.ui).flatMap(([role, color]) => ['--' + role, color])]);
  assert.deepEqual(exported('custom'), custom);
  assert.deepEqual(exported('tide'), tide);
  assert.equal(themes.active(), 'default');
});

test('exported JSON can be imported with its original name or a new name', () => {
  themes.save(custom);
  fs.writeFileSync(file, cli(['export', 'custom']));
  cli(['import', file, 'local']);
  assert.deepEqual(exported('local'), {...custom, name:'local'});
  const shared = {...custom, name:'shared'};
  fs.writeFileSync(file, JSON.stringify(shared));
  cli(['import', file]);
  assert.deepEqual(exported('shared'), shared);
  assert.equal(themes.active(), 'default');
});

test('import accepts PowerShell exports with a UTF-8 or UTF-16LE byte order mark', () => {
  for (const encoding of ['utf8', 'utf16le']) {
    const shared = {...custom, name:encoding, seed:'northern lights 🌌'};
    fs.writeFileSync(file, '\uFEFF' + JSON.stringify(shared) + '\r\n', encoding);
    cli(['import', file]);
    assert.deepEqual(exported(encoding), shared);
  }
});

test('Windows device names cannot be stored on Windows, but exports can be renamed', () => {
  const names = ['con', 'prn', 'aux', 'nul', 'com1', 'com9', 'lpt1', 'lpt9'];
  for (const name of names) {
    if (process.platform === 'win32') {
      assert.throws(() => themes.save({...custom, name}), /reserved on Windows/);
      assert.throws(() => themes.load(name), /reserved on Windows/);
      assert.throws(() => new Preferences(name), /reserved on Windows/);
    } else {
      themes.save({...custom, name});
      assert.equal(themes.load(name).name, name);
    }
  }
  fs.writeFileSync(file, JSON.stringify({...custom, name:'aux'}));
  cli(['import', file, 'aux-light']);
  assert.deepEqual(exported('aux-light'), {...custom, name:'aux-light'});
});

test('use selects a theme and a launch override lasts for one session', () => {
  themes.save(custom);
  cli(['use', 'custom']);
  assert.match(cli(['themes']), /^\* custom\b/m);
  const launch = parse(['--', 'resume', '--last']);
  assert.deepEqual(launch.args, ['resume', '--last']);
  assert.equal(launch.defaults.theme, 'custom');
  assert.equal(launch.defaults.scene, slugs.indexOf('pine'));
  assert.deepEqual(launch.defaults.landscape, {seed:'north sea', colors:[0x99ffed, 0xa897ff, 0xffe18d]});
  assert.equal(launch.defaults.ui.accent, 0xfed481);
  assert.equal(launch.defaults.brightness, 0);
  assert.equal(launch.defaults.paused, true);
  assert.equal(parse(['preview', '--theme', 'lagoon', '--sample']).defaults.theme, 'lagoon');
  assert.equal(parse(['--theme', 'default']).defaults.theme, undefined);
  assert.equal(themes.active(), 'custom');
});

test('Fresh chat, Preview and Studio start on Pinwheel Galaxy without selecting a named theme', () => {
  for (const args of [[], ['preview'], ['--preview'], ['studio'], ['--default-space']]) {
    const {defaults} = parse(args);
    assert.equal(slugs[defaults.scene], 'pinwheel');
    assert.equal(defaults.theme, undefined);
    assert.equal(defaults.cycle, 'Off');
  }
  assert.equal(slugs[parse(['--scene', 'orion']).overrides.scene], 'orion');
  assert(!fs.existsSync(directory));
});

test('Studio honours an explicit default even with an active named theme', () => {
  themes.select('solstice');
  assert.equal(parse(['studio']).defaults.theme, 'solstice');
  const {defaults, baseDefaults} = parse(['studio', '--theme', 'default']);
  assert.deepEqual(defaults, baseDefaults);
  assert.equal(defaults.scene, slugs.indexOf('pinwheel'));
  assert.equal(themes.active(), 'solstice');
});

test('switching back to default drops custom colours and only explicit flags rotate', () => {
  themes.save(custom);
  assert.deepEqual(themes.select('custom'), custom);
  const {defaults, baseDefaults} = parse(['--default-space']);
  assert.equal(defaults.cycle, 'Off');
  assert.equal(defaults.ui.accent, 0xfed481);
  assert.throws(() => themes.select('missing'), /Unknown theme/);
  assert.equal(themes.active(), 'custom');
  assert.equal(themes.select('default'), null);
  assert.deepEqual(baseDefaults, parse(['--default-space']).defaults);
  assert.equal(baseDefaults.cycle, 'Off');
  assert.equal(parse(['--space']).overrides.cycle, 'Space');
  assert.equal(parse(['--cycle']).overrides.cycle, 'All');
  assert.equal(baseDefaults.ui, undefined);
  assert.equal(baseDefaults.landscape, undefined);
});

test('picker preferences stay separate for each theme and out of shared JSON', () => {
  themes.save(custom);
  new Preferences().save('Idle', {brightness:50});
  const profile = new Preferences('custom');
  assert.deepEqual(profile.get('Idle'), {});
  const scene = slugs.indexOf('orion');
  profile.save('Idle', {scene, brightness:87, ui:custom.ui, seed:'unsaved'});
  assert.deepEqual(new Preferences('custom').get('Idle'), {scene, brightness:87});
  assert.deepEqual(new Preferences('lagoon').get('Idle'), {});
  assert.deepEqual(new Preferences().get('Idle'), {brightness:50});
  assert.deepEqual(exported('custom'), custom);
  profile.save('Idle', null);
  assert.deepEqual(new Preferences('custom').get('Idle'), {});
});

test('reset returns the latest settings from disk for undo, preserving other activities', () => {
  const first = new Preferences('lagoon');
  const second = new Preferences('lagoon');
  first.save('Working', {scene:slugs.indexOf('pine')});
  second.save('Working', {speed:1.5});
  const undo = first.save('Working', null);
  assert.deepEqual(undo, {scene:'pine', speed:1.5});
  assert.deepEqual(first.get('Working'), {});
  assert.equal(first.save('Working', null), undefined);
  second.save('Idle', {brightness:70});
  first.save('Working', undo);
  const restored = new Preferences('lagoon');
  assert.deepEqual(restored.get('Working'), {scene:slugs.indexOf('pine'), speed:1.5});
  assert.equal(restored.get('Idle').brightness, 70);
});

test('invalid options and name collisions leave the current theme untouched', () => {
  themes.save(custom);
  themes.select('custom');
  fs.writeFileSync(file, JSON.stringify({...custom, brightness:10}));
  for (const name of ['../bad', 'Bad', 'two words', 'a'.repeat(41)]) {
    cli(['generate', name], /theme name/i);
  }
  for (const name of ['custom', 'lagoon', 'default']) cli(['import', file, name], /already exists/i);
  cli(['generate', 'invalid', '--accent', '#bad'], /RRGGBB/);
  cli(['generate', 'invalid', '--brightness', ''], /brightness/i);
  cli(['generate', 'invalid', '--speed', '0.1'], /speed/i);
  cli(['generate', 'invalid', '--scene', 'missing'], /unknown scene/i);
  cli(['generate', 'invalid', '--from', 'default'], /named theme/i);
  cli(['use', 'missing'], /unknown theme/i);
  assert.equal(themes.active(), 'custom');
  assert.deepEqual(exported('custom'), custom);
  assert(!themes.names().includes('invalid'));
});

test('missing import files explain which path to check without installing anything', () => {
  cli(['import'], /usage: nightdye import FILE/i);
  cli(['import', file], /file not found.*theme to share.json.*check the path/i);
  assert(!fs.existsSync(directory));
});

test('import rejects invalid data, unknown fields, control characters and oversized files', () => {
  for (const [override, diagnostic] of [
    [{version:2}, /version/i], [{command:'unused'}, /unknown field/i],
    [{ui:{...custom.ui, extra:true}}, /unknown field/i], [{ui:{...custom.ui, accent:'red'}}, /accent/i],
    [{colors:custom.colors.slice(1)}, /three/i], [{seed:'\x1b[31m'}, /seed/i], [{paused:'yes'}, /paused/i]
  ]) {
    fs.writeFileSync(file, JSON.stringify({...custom, ...override}));
    cli(['import', file], diagnostic);
  }
  fs.writeFileSync(file, '{broken');
  cli(['import', file], /json/i);
  fs.writeFileSync(file, ' '.repeat(65537));
  cli(['import', file], /64 KiB/i);
  assert(!themes.names().includes('custom'));
});

test('a damaged active theme allows a fallback launch and use default restores preferences', () => {
  new Preferences().save('Idle', {brightness:50});
  const saved = themes.save(custom);
  themes.select('custom');
  fs.writeFileSync(saved, '{broken');
  assert.equal(parse([]).themeError, true);
  assert.throws(() => parse(['--theme', 'custom']), /json/i);
  cli(['use', 'default']);
  assert.equal(parse([]).defaults.theme, undefined);
  assert.equal(parse([]).themeError, false);
  assert.deepEqual(new Preferences().get('Idle'), {brightness:50});
});

async function openStudio(t) {
  const term = new Terminal({cols:100, rows:36, allowProposedApi:true});
  t.after(() => term.dispose());
  // Use Moonlake for the landscape palette and terrain editing tests.
  const {defaults, studioName} = parse(['studio', 'mountains', '--theme', 'lagoon']);
  const screen = new Display(term, defaults);
  const studio = new Studio(studioName, screen);
  screen.studio = studio;
  await new Promise(resolve => term.write(colourSample(term.rows, 54), resolve));
  screen.read();
  function frame() {
    screen.render(13);
    assert.equal(screen.render(13), '', 'Unchanged frames should emit no output');
    const rows = Math.max(0, term.rows - studio.footer().lines.length);
    return screen.previous.slice(0, rows * term.cols);
  }
  function type(keys) {
    for (const key of keys) assert(studio.input(key));
  }
  return {term, screen, studio, defaults, frame, type};
}

test('Studio previews a partial-width chat and handles terminal resizing', async t => {
  const {term, screen, studio, defaults, frame} = await openStudio(t);
  frame();
  assert.equal(defaults.theme, 'lagoon');
  assert.equal(defaults.sample, true);
  assert.equal(screen.content[10 * term.cols + 54].bg, -1);
  assert.notEqual(screen.content[10 * term.cols + 53].bg, -1);
  assert.match(studio.footer().bar, /mountains/);
  for (const [cols, rows] of [[12, 3], [80, 23], [160, 48]]) {
    term.resize(cols, rows);
    screen.resize();
    frame();
  }
});

test('Studio edits exact colours and regenerates terrain without saving', async t => {
  const {defaults, studio, frame, type} = await openStudio(t);
  const accent = defaults.ui.accent;
  type('.');
  assert.notEqual(defaults.ui.accent, accent);
  const previous = defaults.ui.accent;
  type('#fff\r');
  assert.equal(studio.hex, 'fff');
  type('\x1b');
  assert.equal(defaults.ui.accent, previous);
  type('#ff0001\x7f0\r');
  assert.equal(defaults.ui.accent, 0xff0000);
  const beforeSky = frame();
  type('u'.repeat(themes.roles.length) + '#1133ee\r');
  assert.equal(defaults.landscape.colors[0], 0x1133ee);
  const edited = frame();
  assert.notDeepEqual(edited, beforeSky, 'Changing sky colour should change the artwork');
  type('v');
  assert.notDeepEqual(frame(), edited, 'Regenerating should change the terrain');
  assert.equal(defaults.landscape.colors[0], 0x1133ee);
  assert.equal(defaults.ui.accent, 0xff0000);
  assert(!fs.existsSync(directory));
});

test('Generator shows the seed and hands the same draft to Studio only on edit', async t => {
  const {defaults, studio, type} = await openStudio(t);
  type('x');
  const generated = studio.footer();
  assert.match(generated.lines[0], /GENERATOR/);
  assert(generated.lines[1].includes(defaults.landscape.seed));
  assert.match(generated.lines[2], /X reroll.*V terrain.*E edit/);
  assert.deepEqual(generated.colours, []);
  const original = structuredClone(defaults.landscape);
  type('v');
  assert.notEqual(defaults.landscape.seed, original.seed);
  assert.deepEqual(defaults.landscape.colors, original.colors);
  const draft = structuredClone(defaults);
  type('e');
  assert.match(studio.footer().lines[0], /STUDIO/);
  assert(studio.footer().colours.length > 0);
  assert.deepEqual(defaults, draft);
  assert(!fs.existsSync(directory));
});

test('Studio saves and selects a generated draft that renders identically when reloaded', async t => {
  const {term, defaults, studio, frame, type} = await openStudio(t);
  assert.equal(studio.input('t'), false);
  assert.equal(defaults.theme, 'lagoon');
  type('x');
  assert.equal(defaults.theme, 'mountains');
  const generated = frame();
  assert(!fs.existsSync(directory));
  studio.save();
  assert.equal(themes.active(), 'mountains');
  const theme = themes.renderOptions(themes.load('mountains'));
  assert.deepEqual(theme.ui, defaults.ui);
  assert.deepEqual(theme.landscape, defaults.landscape);
  const next = new Display(term, theme);
  next.render(13);
  assert.deepEqual(next.previous.slice(0, generated.length), generated);
  assert.throws(() => studio.save(), /already exists/);
});

test('Studio pastes exactly one colour, stages it and rejects stale or ambiguous input', async t => {
  const {studio, defaults, type} = await openStudio(t);
  const accent = defaults.ui.accent;
  assert(!studio.pasteHex('123456'));
  type('#123');
  for (const text of ['#abc', '#ab12dz', 'fff000k', '012345\n6789ab', 'accent: #123abc', '']) {
    assert(studio.pasteHex(' #ABCDEF\r\n'));
    assert.equal(studio.hex, 'abcdef');
    assert(!studio.pasteHex(text));
    assert.match(studio.footer().bar, /Paste one #RRGGBB/);
    type('\r');
    assert.equal(studio.hex, '');
    assert.equal(defaults.ui.accent, accent);
  }
  assert(studio.pasteHex('  12Fe34  '));
  assert.equal(defaults.ui.accent, accent);
  type('\x7fa\r');
  assert.equal(defaults.ui.accent, 0x12fe3a);
  assert.equal(studio.hex, null);
  assert(!fs.existsSync(directory));
});

test('Studio restores individual swatches and keeps greys neutral across hue steps', async t => {
  const {studio, defaults, type} = await openStudio(t);
  const initial = structuredClone(defaults);
  type('#888888\r.,');
  assert.equal(defaults.ui.accent, 0x888888);
  type('\t#ddeeaa\rr');
  assert.equal(defaults.ui.foreground, initial.ui.foreground);
  assert.equal(defaults.ui.accent, 0x888888);
  type('u'.repeat(themes.roles.length - 1) + '#000000\rvr');
  assert.deepEqual(defaults.landscape.colors, initial.landscape.colors);
  assert.notEqual(defaults.landscape.seed, initial.landscape.seed);
  Object.assign(defaults, {brightness:0, speed:2.3, paused:true});
  type('xx');
  assert.equal(defaults.theme, studio.name);
  assert.deepEqual([defaults.brightness, defaults.speed, defaults.paused], [0, 2.3, true]);
  const generated = structuredClone(defaults);
  type('e#ff0000\rr');
  assert.deepEqual(defaults, generated);
});

test('Studio keeps the active value and complete shortcuts in compact footers', async t => {
  const {studio, screen, term, type} = await openStudio(t);
  type('\t');
  studio.undoAvailable = true;
  for (const w of [25, 32, 40, 60, 80, 100]) {
    term.resize(w, 12);
    screen.resize();
    const {lines, bar} = studio.footer();
    for (const line of [...lines, bar]) assert(line.length <= w, line);
    const text = lines.join('\n');
    assert.match(text, /foreground #[0-9a-f]{6}/);
    assert.match(text, /Tab\/U.*# hex/);
    assert.match(text, /R restore/);
    if (w >= 40) assert.match(text, /T themes.*Z undo/);
    assert.match(bar, /save.*Q/);
  }
});

test('Compact Studio sample keeps both sides of the edit above the footer', async t => {
  for (const [cols,rows] of [[40,12], [80,24]]) {
    const term = new Terminal({cols, rows, allowProposedApi:true});
    t.after(() => term.dispose());
    await new Promise(resolve => term.write(colourSample(rows, Math.min(cols,54)), resolve));
    const text = Array.from({length:rows-3}, (_, i) => term.buffer.active.getLine(i).translateToString(true)).join('\n');
    assert.match(text, /− .*hour >= 20/);
    assert.match(text, /\+ .*hour >= 18 \|\| hour < 6/);
  }
});

test('Studio preserves edits on write errors and offers a new name on collision', async t => {
  const {studio, defaults, type} = await openStudio(t);
  type('#ddeeaa\r');
  fs.mkdirSync(directory, {recursive:true});
  fs.writeFileSync(themes.themesDir, 'blocked');
  assert.throws(() => studio.save());
  assert.match(studio.footer().bar, /Enter retry/);
  fs.unlinkSync(themes.themesDir);
  const other = {...custom, name:studio.name};
  themes.save(other);
  assert.throws(() => studio.save(), {code:'EEXIST'});
  assert.match(studio.footer().bar, /N new name/);
  type('n');
  assert.match(studio.name, /^mix-/);
  assert.equal(defaults.ui.accent, 0xddeeaa);
  studio.save();
  assert.deepEqual(themes.load(other.name), other);
  assert.equal(themes.load(studio.name).ui.accent, '#ddeeaa');
});

test('Studio retries activation without trying to create the same theme twice', async t => {
  const {studio, type} = await openStudio(t);
  type('#112233\r');
  const active = path.join(directory, 'active-theme');
  fs.mkdirSync(active, {recursive:true});
  assert.throws(() => studio.save());
  assert(studio.pendingActivation);
  assert.match(studio.footer().bar, /Enter retry activation/);
  assert.equal(studio.input('x'), false);
  const saved = themes.load(studio.name);
  assert.equal(saved.ui.accent, '#112233');
  fs.rmdirSync(active);
  assert.deepEqual(studio.save().theme, saved);
  assert.equal(themes.active(), studio.name);
  assert(!studio.pendingActivation);
});
