'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {randomBytes, createHash} = require('node:crypto');
const {slugs, rgb, mix} = require('./art.cjs');
const presets = require('./presets.json');

const states = ['Idle', 'Thinking', 'Working', 'Waiting'];
const configHome = process.env.XDG_CONFIG_HOME;
const directory = path.join(configHome && path.isAbsolute(configHome) ? configHome : path.join(os.homedir(), '.config'), 'nightdye');
const legacy = path.join(path.dirname(directory), 'afterglow');

// Read existing 0.1.x settings in place. All writes go to Nightdye, so trying
// the new version never changes a previous installation's data.
function sourceFile(file) {
  if (fs.existsSync(file)) return file;
  const previous = path.join(legacy, path.relative(directory, file));
  return fs.existsSync(previous) ? previous : file;
}

const builtins = presets.map(theme => theme.name);
const themesDir = path.join(directory, 'themes');
const activeFile = path.join(directory, 'active-theme');
const roles = ['accent', 'foreground', 'muted', 'panel', 'added', 'removed', 'background'];
const validName = /^[a-z0-9][a-z0-9-]{0,39}$/;
const reserved = name => process.platform === 'win32' && /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(name);
const toHex = c => '#' + c.toString(16).padStart(6, '0');
const toRGB = hex => parseInt(hex.slice(1), 16);
const randomSeed = () => randomBytes(5).toString('hex');
const draftName = () => 'mix-' + randomSeed();
const encode = theme => JSON.stringify(theme, null, 2) + '\n';

function checkName(name) {
  if (typeof name !== 'string' || !validName.test(name)) {
    throw Error('Use a theme name of 1–40 lowercase letters, digits or hyphens, starting with a letter or digit.');
  }
  return name;
}

function checkKeys(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected a ' + label + ' object.');
  if (Object.keys(value).some(k => !keys.includes(k))) throw Error('Unknown field in ' + label + '.');
}

// Accept only the data the renderer needs. Imported files never contain paths,
// commands or terminal escape sequences interpreted by the launcher.
function validate(theme) {
  checkKeys(theme, ['version', 'name', 'scene', 'seed', 'colors', 'brightness', 'speed', 'paused', 'ui'], 'theme');
  if (theme.version !== 1) throw Error('Expected theme version 1.');
  checkName(theme.name);
  if (!slugs.includes(theme.scene)) throw Error('Unknown scene. Run nightdye scenes --all to list them.');
  if (typeof theme.seed !== 'string' || !theme.seed.trim() || theme.seed.length > 128 || /[\x00-\x1f\x7f-\x9f]/.test(theme.seed)) {
    throw Error('Use a seed of 1–128 printable characters.');
  }
  if (!Number.isFinite(theme.brightness) || theme.brightness < 0 || theme.brightness > 100) throw Error('Brightness must be 0–100.');
  if (!Number.isFinite(theme.speed) || theme.speed < 0.2 || theme.speed > 2.5) throw Error('Speed must be 0.2–2.5.');
  if (typeof theme.paused !== 'boolean') throw Error('Paused must be true or false.');
  const hex = value => typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value);
  if (!Array.isArray(theme.colors) || theme.colors.length !== 3 || !theme.colors.every(hex)) {
    throw Error('Use three #RRGGBB colours for Moonlake.');
  }
  checkKeys(theme.ui, roles, 'ui');
  for (const role of roles) {
    if (!hex(theme.ui[role])) throw Error('Use #RRGGBB for ui.' + role + '.');
  }
  return theme;
}

function readFile(file) {
  let text;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 65536) throw Error('Expected a JSON file up to 64 KiB.');
    // Windows PowerShell redirects native output as UTF-16LE with a BOM.
    const bytes = fs.readFileSync(file);
    text = bytes.toString(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '');
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      throw Error('Theme file not found at ' + JSON.stringify(file) + '. Check the path to the exported JSON file.');
    }
    if (error.code === 'EACCES' || error.code === 'EPERM') {
      throw Error('Cannot read ' + JSON.stringify(file) + '. Check the file permissions.');
    }
    throw error;
  }
  let theme;
  try { theme = JSON.parse(text); }
  catch { throw Error('Invalid theme JSON. Check the file or export the theme again.'); }
  return validate(theme);
}

// Check the stored name separately so a Unix export can still be renamed on import.
function filename(name, folder = themesDir) {
  checkName(name);
  if (reserved(name)) throw Error('Theme name "' + name + '" is reserved on Windows. Choose a different name.');
  return path.join(folder, name + '.json');
}

function load(name) {
  if (name === 'default') return null;
  // Drafts and --from can modify nested colours. Never mutate a bundled preset.
  const preset = presets.find(theme => theme.name === name);
  if (preset) return validate(structuredClone(preset));
  const file = sourceFile(filename(name));
  if (!fs.existsSync(file)) throw Error('Unknown theme "' + name + '". Run nightdye themes to list them.');
  const theme = readFile(file);
  if (theme.name !== name) throw Error('Theme name must match its filename in ' + file);
  return theme;
}

function names() {
  const files = new Set();
  for (const folder of [themesDir, path.join(legacy, 'themes')]) {
    try { for (const file of fs.readdirSync(folder)) files.add(file); }
    catch (e) { if (folder === themesDir && e.code !== 'ENOENT') throw e; }
  }
  const user = [...files].filter(file => file.endsWith('.json')).map(file => file.slice(0, -5))
    .filter(name => validName.test(name) && !reserved(name) && name !== 'default' && !builtins.includes(name));
  return [...builtins, ...user.sort()];
}

function available(name) {
  if (name === 'default' || builtins.includes(name) || fs.existsSync(sourceFile(filename(name)))) {
    throw Object.assign(Error('Theme "' + name + '" already exists. Choose a new name.'), {code:'EEXIST'});
  }
}

function save(theme) {
  validate(theme);
  available(theme.name);
  fs.mkdirSync(themesDir, {recursive:true, mode:0o700});
  const file = filename(theme.name);
  fs.writeFileSync(file, encode(theme), {flag:'wx', mode:0o600});
  return file;
}

function active() {
  try { return checkName(fs.readFileSync(sourceFile(activeFile), 'utf8').trim()); }
  catch (e) { if (e.code === 'ENOENT') return 'default'; throw e; }
}

// Publish a complete file on the same filesystem, even with multiple sessions.
function replaceFile(file, contents) {
  fs.mkdirSync(path.dirname(file), {recursive:true, mode:0o700});
  const temp = file + '.' + randomSeed();
  fs.writeFileSync(temp, contents, {flag:'wx', mode:0o600});
  try { fs.renameSync(temp, file); }
  finally { fs.rmSync(temp, {force:true}); }
}

function select(name) {
  const theme = load(name);
  replaceFile(activeFile, name + '\n');
  return theme;
}

// The seed drives the landscape and a related set of dark UI and sky colours.
function hsl(h, s, l) {
  const a = s * Math.min(l, 1-l);
  const channel = n => {
    const k = (n + h / 30 + 12) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k-3, 9-k, 1))));
  };
  return rgb(channel(0), channel(8), channel(4));
}

function generate(name, seed = randomSeed(), accent) {
  if (accent !== undefined && !/^#[a-f\d]{6}$/i.test(accent)) throw Error('Use #RRGGBB for the accent.');
  const bytes = createHash('sha256').update(seed).digest();
  const hue = bytes[0] * 360 / 256;
  const primary = accent ? toRGB(accent) : hsl(hue, 0.82, 0.73);
  const secondary = hsl(hue + 45 + bytes[1] / 3, 0.85, 0.68);
  const highlight = hsl(hue + 156 + bytes[2] / 3, 0.95, 0.81);
  const tint = (base, k) => toHex(mix(base, primary, k));
  return validate({
    version:1, name, scene:'moonlake', seed,
    colors:[primary, secondary, highlight].map(toHex),
    brightness:84, speed:0.8, paused:false,
    ui:{
      background:tint(0x050815, 0.045), foreground:tint(0xffffff, 0.12),
      accent:toHex(primary), panel:tint(0x101324, 0.16),
      muted:tint(0x9fabc3, 0.22), added:tint(0x79fab3, 0.1), removed:tint(0xff8795, 0.1)
    }
  });
}

function renderOptions(theme) {
  if (!theme) return {};
  return {
    theme:theme.name, scene:slugs.indexOf(theme.scene), brightness:theme.brightness,
    speed:theme.speed, paused:theme.paused, cycle:'Off',
    landscape:{seed:theme.seed, colors:theme.colors.map(toRGB)},
    ui:Object.fromEntries(roles.map(role => [role, toRGB(theme.ui[role])]))
  };
}

// Save only picker choices. Keep launch flags, rotation progress and terminal
// content out of the profile. Scene names on disk survive shortcut changes.
function settings(value) {
  const result = {};
  if (!value || typeof value !== 'object') return result;
  if (slugs.includes(value.scene)) result.scene = value.scene;
  for (const [key, low, high] of [['brightness', 0, 100], ['speed', 0.2, 2.5]]) {
    const n = value[key];
    if (Number.isFinite(n) && n >= low && n <= high) result[key] = n;
  }
  for (const key of ['paused', 'plain', 'reactive']) {
    if (typeof value[key] === 'boolean') result[key] = value[key];
  }
  return result;
}

function readProfile(file) {
  let data;
  try { data = JSON.parse(fs.readFileSync(sourceFile(file), 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('Invalid preferences');
  const result = {};
  for (const state of states) {
    if (data[state]) result[state] = settings(data[state]);
  }
  return result;
}

class Preferences {
  constructor(theme) {
    this.file = theme ? filename(theme, path.join(directory, 'profiles')) : path.join(directory, 'preferences.json');
    try { this.saved = readProfile(this.file); }
    catch { this.saved = {}; this.error = true; }
  }

  get(state) {
    const values = {...this.saved[state]};
    if (values.scene !== undefined) values.scene = slugs.indexOf(values.scene);
    return values;
  }

  save(state, changes) {
    try {
      // Pick up any changes made by other terminal tabs.
      const saved = readProfile(this.file);
      // Undo must restore the version being reset, even if another tab edited it.
      const previous = saved[state];
      if (changes) {
        const patch = {...changes};
        if (Number.isInteger(patch.scene)) patch.scene = slugs[patch.scene];
        saved[state] = {...saved[state], ...settings(patch)};
      } else {
        delete saved[state];
      }
      replaceFile(this.file, encode(saved));
      this.saved = saved;
      this.error = false;
      if (!changes) return previous;
    } catch {
      // A broken or read-only preferences file must never interrupt Codex.
      this.error = true;
    }
  }
}

module.exports = {Preferences, states, directory, themesDir, roles, builtins, checkName, validate, load, names, readFile, available,
  save, active, select, generate, renderOptions, encode, randomSeed, draftName, toHex, hsl};
