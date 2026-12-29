'use strict';
const {parseArgs} = require('node:util');
const {slugs, names, keys, starters, gallery} = require('./art.cjs');
const themes = require('./themes.cjs');
const {version} = require('../package.json');
const defaultScene = 'pinwheel';
const windows = process.platform === 'win32';
const shell = windows ? 'PowerShell' : 'zsh';

const usage = `Nightdye ${version}  ·  Animated backgrounds and UI colours for Codex CLI

  nightdye [--theme NAME] [--scene SCENE] [--space | --cycle] [-- CODEX_ARGS...]

Press Ctrl-G in Codex. Use ↑↓ to move, Enter to choose and Esc to go back.
  T themes   1–4 starters   L all backgrounds   X generate
  In Themes, use ↑↓ to preview, Enter to apply or E to edit a copy.
  −/+ brightness   [/] speed   P pause   0 plain text
  Tab activity   D reset   Z undo reset   A busy speed (Thinking and Working)

  nightdye preview [--sample]        Try backgrounds offline with a sample chat
  nightdye studio [NEW_NAME]         Edit a copy of a theme
  nightdye generate [NAME]           Open Generator or save a named theme directly
  nightdye scenes [--all]            List four starters or the full gallery
  nightdye themes                    List installed themes
  nightdye use NAME                  Select a theme, or use default to reset
  nightdye export NAME               Write a JSON theme to stdout
  nightdye import FILE [NEW_NAME]    Validate and install a JSON theme
  nightdye enable | disable          Add or remove automatic startup in ${shell}
  nightdye help COMMAND              Show keys, options and examples

Use --scene for one background, --space or --cycle to rotate space or all scenes.
Try nightdye preview --theme default --sample or nightdye help generate.`;

const help = {
  preview:`nightdye preview [--theme NAME] [--scene SCENE] [--sample] [--space | --cycle]

  ←→ browse   1–4 starters   L all backgrounds   C sample chat   Q quit
  T themes   X generate   Ctrl-G controls   −/+ brightness   [/] speed   P pause

Preview (also --preview) runs offline. In Themes, use ↑↓ to compare, Enter to
try a theme temporarily, E to edit a copy or Esc to cancel.

  nightdye preview --theme default --sample`,
  studio:`nightdye studio [NEW_NAME] [--theme NAME] [--scene SCENE]

  Tab next swatch   , or . change hue   R reset swatch   C sample chat
  # then six hex digits and Enter to apply a colour
  T themes, then Enter to load into the draft   Z undo load
  Enter saves and selects a new theme. Q discards the draft.

Use --theme default for Pinwheel Galaxy with the default colours.
Omit NEW_NAME for a generated name. Studio keeps the source theme intact.

  nightdye studio midnight --theme lagoon`,
  generate:`nightdye generate [NAME] [options]

  X reroll   V change terrain   E edit colours   T themes
  Enter saves and selects the draft. Q discards it.

Omit NAME to open Generator. With NAME, save directly without selecting.
  --seed TEXT                         Reproduce a landscape
  --from NAME                         Copy an installed named theme
  --scene SCENE                       Choose a background
  --colors '#53dfd0,#8683ff,#ffd3a2'  Moonlake sky, horizon and moon
  --brightness 0..100  --speed 0.2..2.5  --paused
  --background, --foreground, --accent, --panel, --muted, --added, --removed
  Each UI option takes a quoted '#RRGGBB' value.

  nightdye generate tide --seed "north sea" --accent '#81eaff'
  nightdye use tide`,
  scenes:`nightdye scenes [--all]

List starter shortcuts and scene names. Add --all for the full gallery.
Try a scene with nightdye preview --scene pine.`,
  themes:`nightdye themes

List installed themes and their backgrounds. * marks the selected theme.
Try nightdye preview --theme lagoon --sample or nightdye use lagoon.`,
  use:`nightdye use NAME

Select an installed theme for future sessions. Run nightdye themes to list them.
Run nightdye use default to return to the original colours.`,
  export:`nightdye export NAME

Write a named theme as JSON. Redirect the output to save a file.
  nightdye export lagoon > lagoon.json`,
  import:`nightdye import FILE [NEW_NAME]

Install an exported theme (version 1 JSON, up to 64 KiB). Choose a new name
if the original already exists. Use nightdye use NAME to select it.
  nightdye import lagoon.json coastal`,
  enable:`nightdye enable

Add Nightdye to your ${shell} startup file. Open a new tab and run codex.
Press Ctrl-G for controls. Run ${windows ? 'codex.cmd or codex.exe' : 'command codex'} to skip Nightdye once.`,
  disable:`nightdye disable

Remove Nightdye from your ${shell} startup file, then open a new terminal tab.
Your themes and settings are preserved.`
};

function showHelp(command) {
  if (!command || command === 'help') return console.log(usage);
  if (!Object.hasOwn(help, command)) throw Error('Unknown command. Run nightdye --help.');
  console.log(help[command]);
}

const strings = fields => Object.fromEntries(fields.map(k => [k, {type:'string'}]));
const flags = fields => Object.fromEntries(fields.map(k => [k, {type:'boolean'}]));

function baseOptions(preview, sample) {
  return {
    scene:slugs.indexOf(defaultScene), brightness:preview ? 86 : 58, speed:0.8, paused:false, plain:false,
    reactive:true, cycle:'Off', preview, sample
  };
}

function generate(args) {
  const {positionals, values} = parseArgs({args, allowPositionals:true, options:{
    ...strings(['seed','scene','colors','brightness','speed','from', ...themes.roles]),
    paused:{type:'boolean'}
  }});
  if (positionals.length > 1) throw Error('Usage: nightdye generate [NAME] [options]');
  const name = themes.checkName(positionals[0] ?? themes.draftName());
  const theme = values.from === undefined ? themes.generate(name, values.seed, values.accent) : themes.load(values.from);
  if (!theme) throw Error('Choose a named theme to copy. Use nightdye themes for a list.');
  theme.name = name;
  for (const field of ['scene','seed','paused']) if (values[field] !== undefined) theme[field] = values[field];
  for (const field of ['brightness','speed']) {
    if (values[field] !== undefined) theme[field] = values[field].trim() ? Number(values[field]) : NaN;
  }
  for (const role of themes.roles) if (values[role] !== undefined) theme.ui[role] = values[role];
  if (values.colors !== undefined) theme.colors = values.colors.split(',').map(s => s.trim());
  if (positionals.length) return create(theme);

  // Validate the draft before opening Generator, even though saving is deferred.
  themes.validate(theme);
  themes.available(name);
  const baseDefaults = baseOptions(true, false);
  const defaults = {...baseDefaults, ...themes.renderOptions(theme)};
  return {baseDefaults, defaults, overrides:{}, args:[], studioName:name, generating:true, themeError:false};
}

function create(theme) {
  const file = themes.save(theme);
  console.log('Saved ' + file + '\nTry it with nightdye preview --sample --theme ' + theme.name +
    '\nKeep it with nightdye use ' + theme.name);
}

// Noninteractive commands return before loading the terminal or C helper.
function parse(argv) {
  const separator = argv.indexOf('--');
  const args = separator < 0 ? argv.slice() : argv.slice(0, separator);
  const codexArgs = separator < 0 ? [] : argv.slice(separator + 1);
  const cmd = args[0]?.startsWith('-') ? undefined : args.shift();
  if (args.includes('--help') || args.includes('-h')) {
    return showHelp(cmd ?? (args.includes('--preview') ? 'preview' : undefined));
  }
  if (separator >= 0 && cmd) throw Error('Only live sessions accept Codex arguments after --.');
  const count = (n, hint=cmd) => {
    if (args.length !== n) throw Error('Usage: nightdye ' + hint);
  };
  switch (cmd) {
    case 'help':
      if (args.length > 1) throw Error('Usage: nightdye help [COMMAND]');
      return showHelp(args[0]);
    case 'scenes':
      if (args.length && (args.length !== 1 || args[0] !== '--all')) {
        throw Error('Usage: nightdye scenes [--all]');
      }
      for (const i of args.length ? gallery : starters) {
        console.log(keys[i].toUpperCase() + '  ' + slugs[i].padEnd(14) + names[i]);
      }
      return;
    case 'themes': {
      count(0);
      let selected;
      try { selected = themes.active(); themes.load(selected); }
      catch { console.error('Active theme unavailable. Run nightdye use default to reset.'); }
      for (const name of ['default', ...themes.names()]) {
        let scene;
        try { scene = themes.load(name)?.scene ?? defaultScene; }
        catch { scene = 'invalid JSON or settings'; }
        console.log((selected === name ? '* ' : '  ') + name.padEnd(18) + '  ' + scene);
      }
      console.log('\nCustom themes in ' + themes.themesDir);
      return;
    }
    case 'generate': return generate(args);
    case 'import': {
      if (args.length < 1 || args.length > 2) throw Error('Usage: nightdye import FILE [NEW_NAME]');
      const theme = themes.readFile(args[0]);
      if (args.length === 2) theme.name = args[1];
      return create(theme);
    }
    case 'export': {
      count(1, 'export NAME');
      const theme = themes.load(args[0]);
      if (!theme) throw Error('Choose a named theme to export.');
      process.stdout.write(themes.encode(theme));
      return;
    }
    case 'use':
      count(1, 'use NAME');
      themes.select(args[0]);
      console.log('Selected ' + args[0] + ' for future Nightdye sessions.');
      return;
    case 'enable': case 'disable':
      count(0);
      require('./setup.cjs').install(cmd === 'disable');
      return;
    case 'studio': case 'preview': case undefined: break;
    default: throw Error('Unknown command. Run nightdye --help.');
  }
  const studio = cmd === 'studio';
  const {values, positionals} = parseArgs({args, allowPositionals:studio, options:{
    ...strings(['scene', 'theme']), ...flags(['preview','cycle','space','sample','default-space']),
    version:{type:'boolean', short:'V'}
  }});
  if (values.version) { console.log(version); return; }
  const preview = studio || cmd === 'preview' || !!values.preview;
  if (values.sample && !preview) throw Error('Use --sample in preview or studio.');
  if (preview && codexArgs.length) throw Error('Preview does not start Codex.');
  if (values.cycle && values.space) throw Error('Choose either --space or --cycle.');
  if (studio && (values.cycle || values.space)) throw Error('Studio edits a single scene.');
  if (positionals.length > 1) throw Error('Usage: nightdye studio [NEW_NAME] [--theme NAME]');
  const studioName = studio ? (positionals[0] ?? themes.draftName()) : undefined;
  if (studio) themes.available(studioName);
  const overrides = {};
  if (values.scene !== undefined) {
    overrides.scene = slugs.indexOf(values.scene);
    if (overrides.scene === -1) throw Error('Unknown scene. Run nightdye scenes --all to list them.');
    overrides.cycle = 'Off';
    overrides.plain = false;
  }
  if (values.space) overrides.cycle = 'Space';
  if (values.cycle) overrides.cycle = 'All';

  let theme, themeError = false;
  if (values.theme !== undefined) theme = themes.load(values.theme);
  else {
    try { theme = themes.load(themes.active()); }
    catch { themeError = true; }
  }
  // Older launchers still pass --default-space. Only explicit --space or
  // --cycle requests should start a timer.
  const baseDefaults = baseOptions(preview, studio || values.sample);
  const defaults = {...baseDefaults, ...themes.renderOptions(theme)};
  return {baseDefaults, defaults, overrides, args:codexArgs, studioName, themeError};
}
module.exports = {parse};
