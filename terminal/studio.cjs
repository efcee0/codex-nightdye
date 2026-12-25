'use strict';
const {isDeepStrictEqual} = require('node:util');
const {names, slugs, accents} = require('./art.cjs');
const {roles, toHex, hsl, randomSeed, draftName, generate, renderOptions, load, save, select} = require('./themes.cjs');

function rotate(rgb, degrees) {
  const [r,g,b] = [rgb >> 16, (rgb >> 8) & 255, rgb & 255].map(n => n / 255);
  const hi = Math.max(r,g,b), lo = Math.min(r,g,b), delta = hi - lo;
  if (!delta) return rgb; // Greys have no hue.
  const l = (hi + lo) / 2;
  const hue = hi === r ? (g-b)/delta : hi === g ? 2+(b-r)/delta : 4+(r-g)/delta;
  return hsl(60*hue + degrees, delta/(1-Math.abs(2*l-1)), l);
}

// Keep shortcuts whole on small terminals.
const fit = (width, ...choices) => choices.find(s => s.length <= width) ?? '';
const clip = (s, width) => width < 1 ? '' : s.length <= width ? s : s.slice(0, width-1) + '…';

// A draft only touches disk when the user explicitly saves. Changes to the
// draft's UI use a fresh object so Display re-reads existing terminal cells.
class Studio {
  constructor(name, screen, live = false, generating = false) {
    this.name = name;
    this.screen = screen;
    this.live = live;
    this.generating = generating;
    this.options = screen.options;
    // The default theme uses the renderer's built-in colours. Give its copy
    // real swatches so it can be edited and saved just like a named theme.
    this.options.theme ??= 'default';
    this.options.ui ??= {
      background:0x070b17, foreground:0xeaeef8, accent:accents[this.options.scene],
      panel:0x181c2b, muted:0x99a4bb, added:0x80e4b0, removed:0xff8794
    };
    this.options.landscape ??= {seed:'moonlake', colors:[0x68acff, 0xc68cff, 0xffda96]};
    this.index = 0;
    this.hex = null;
    this.hexError = '';
    this.error = '';
    this.pendingActivation = null;
    this.nameConflict = false;
    this.rememberColours();
  }

  get channels() {
    return slugs[this.options.scene] === 'moonlake' ? [...roles,'sky','horizon','moon'] : roles;
  }

  get colours() {
    const {ui, landscape} = this.options;
    return this.channels.map((role, i) => i < roles.length ? ui[role] : landscape.colors[i - roles.length]);
  }

  rememberColours() {
    const {ui, landscape} = this.options;
    // Include Moonlake even if the current scene hides its swatches.
    this.original = [...roles.map(role => ui[role]), ...landscape.colors];
  }

  adjust(value) {
    const o = this.options;
    if (value === this.colours[this.index]) return;
    if (this.index < roles.length) o.ui = {...o.ui, [roles[this.index]]:value};
    else {
      o.landscape.colors[this.index - roles.length] = value;
      this.screen.newScene();
    }
  }

  pasteHex(text) {
    if (this.hex === null) return false;
    const match = /^#?([0-9a-f]{6})$/i.exec(text.trim());
    // Reject the whole paste, including any previously staged digits.
    this.hex = match ? match[1].toLowerCase() : '';
    this.hexError = match ? '' : 'Paste one #RRGGBB value';
    return !!match;
  }

  // Enter confirms the six digits first. Saving needs a separate Enter.
  input(key) {
    if (this.pendingActivation) return false;
    if (this.hex !== null) {
      if (key === '\x1b' || key === '\x03') this.hex = null;
      else if (key === '\x7f' || key === '\b') this.hex = this.hex.slice(0,-1);
      else if (/^[0-9a-f]$/i.test(key) && this.hex.length < 6) this.hex += key.toLowerCase();
      else if (key === '\r' && this.hex.length === 6 && !this.hexError) {
        this.adjust(parseInt(this.hex, 16));
        this.hex = null;
      } else {
        this.hexError ||= 'Use exactly 6 hex digits';
        return true;
      }
      this.hexError = '';
      return true;
    }
    const o = this.options;
    if (this.generating && ['e', 'u', '\t', '#', ',', '.'].includes(key)) {
      // Edit the same draft, so the terrain and palette stay as previewed.
      this.generating = false;
      if (key === 'e') return true;
    }
    if (this.index >= this.channels.length) this.index = 0;
    if (key === 'u' || key === '\t') this.index = (this.index + 1) % this.channels.length;
    else if (key === '#') this.hex = '';
    else if (key === 'r' && !this.generating) this.adjust(this.original[this.index]);
    else if (key === ',' || key === '.') this.adjust(rotate(this.colours[this.index], key === ',' ? -15 : 15));
    else if (key === 'v') {
      o.scene = slugs.indexOf('moonlake');
      o.landscape.seed = randomSeed();
      this.screen.newScene();
    } else if (key === 'x') {
      const {theme, scene, ui, landscape} = renderOptions(generate(this.name));
      Object.assign(o, {theme, scene, ui, landscape});
      this.rememberColours();
      this.generating = true;
      this.index = 0;
      this.screen.newScene();
    } else if (key === 'n' && this.nameConflict) {
      const next = draftName();
      if (o.theme === this.name) o.theme = next;
      this.name = next;
      this.nameConflict = false;
      this.error = '';
    } else return false;
    return true;
  }

  save() {
    if (!this.pendingActivation) {
      const {scene,brightness,speed,paused,ui,landscape} = this.options;
      const theme = {
        version:1, name:this.name, scene:slugs[scene], seed:landscape.seed,
        colors:landscape.colors.map(toHex), brightness, speed, paused,
        ui:Object.fromEntries(roles.map(role => [role, toHex(ui[role])]))
      };
      try {
        this.pendingActivation = {theme, file:save(theme)};
      } catch (error) {
        this.nameConflict = error.code === 'EEXIST';
        this.error = this.nameConflict ? 'Name already exists' : 'Save failed';
        if (!this.nameConflict && error.code) this.error += ' (' + error.code + ')';
        throw error;
      }
    } else {
      // A retry must never rewrite the saved file or activate a replacement.
      try {
        if (!isDeepStrictEqual(load(this.name), this.pendingActivation.theme)) throw Error('Saved theme changed');
      } catch (error) {
        this.pendingActivation = null;
        this.nameConflict = true;
        this.error = 'Saved theme changed or unavailable';
        throw error;
      }
    }
    const {theme, file} = this.pendingActivation;
    try {
      select(this.name);
    } catch (error) {
      this.error = 'Activation failed' + (error.code ? ' (' + error.code + ')' : '');
      throw error;
    }
    this.pendingActivation = null;
    this.nameConflict = false;
    this.error = '';
    const message = 'Saved and selected ' + this.name + ' in ' + file + '\nRun nightdye to start Codex.';
    return {theme, message};
  }

  footer() {
    const {scene, theme, brightness, speed, paused} = this.options;
    const {w} = this.screen;
    if (this.pendingActivation) {
      return {
        colours:[],
        lines:[clip(' Saved ' + this.name, w), clip(' ' + this.error, w),
          fit(w, ' Later, run nightdye use ' + this.name, ' nightdye use ' + this.name)],
        bar:fit(w, ' Enter retry activation   Q leave saved theme inactive',
          ' Enter retry activation   Q exit', ' Enter retry  Q exit', '↵ retry  Q', '↵ Q')
      };
    }
    const mode = this.generating ? ' GENERATOR' : ' STUDIO';
    const sceneTitle = mode + '  ' + names[scene];
    const settings = '  ' + brightness + '%  ' + (paused ? 'Paused' : speed + '×');
    const title = sceneTitle + settings + (theme === this.name ? '' : '  /  ' + theme);
    const header = fit(w, title + '    − + brightness   [ ] speed   P pause', title,
      sceneTitle + settings, sceneTitle, mode, mode.trim());
    let bar = fit(w, ' Enter save & use   ' + this.name + '     Q discard',
      '↵ save & use ' + this.name + '  Q discard', ' Enter save & use   Q discard',
      ' Enter save  Q exit', '↵ save  Q', '↵ Q');
    const sample = this.live ? '' : '   C sample';
    const undo = this.undoAvailable ? '   Z undo' : '';
    const undoKey = this.undoAvailable ? ' Z' : '';
    let lines, colours = [];
    if (this.generating) {
      // The footer renderer reserves one column per character.
      const seed = this.options.landscape.seed.replace(/[^\x20-\x7e]/gu, ch => '\\u{' + ch.codePointAt(0).toString(16) + '}');
      const actions = ' X reroll   V terrain   E edit   T themes' + undo;
      lines = [header, clip(' Seed   ' + seed, w),
        fit(w, actions + sample + '   Ctrl-G controls', actions + '   Ctrl-G', actions,
          ' X new  V land  E edit  T themes' + undoKey, ' X new  V land  E edit', ' X/V  E edit', 'X V E')];
    } else {
      if (this.index >= this.channels.length) this.index = 0;
      const field = this.channels[this.index];
      const editing = this.hex !== null;
      colours = this.colours;
      const value = editing ? '#' + this.hex.padEnd(6,'_') : toHex(colours[this.index]);
      const label = field.padEnd(10) + ' ' + value;
      const short = ' Tab/U  # hex';
      // Keep the field and value in view even when the palette won't fit.
      const all = w >= colours.length*3 + 1 + label.length + short.length;
      if (!all) colours = w >= 4 + label.length ? [colours[this.index]] : [];
      const swatches = colours.map((_,i) => !all || i === this.index ? '›  ' : '   ').join('');
      const active = fit(w, swatches + ' ' + label, field + ' ' + value,
        clip(field, w - 8) + ' ' + value, value);
      const room = w - active.length;
      const themes = 'T themes' + undo;
      const actions = ' X generate   V terrain   ' + themes + '   ← → scene';
      const edit = fit(room, '   Tab/U next   # hex   , . hue   R restore',
        ' Tab/U next  # hex  , . hue  R restore', ' Tab/U # hex  ,. hue  R restore');
      if (editing) {
        lines = [header, active, fit(w, ' Type or paste 6 hex digits   Enter apply colour   Esc cancel',
          ' 6 hex digits   Enter apply  Esc cancel', ' Enter apply  Esc cancel', '↵ apply Esc', '↵ Esc')];
        bar = this.hexError ? fit(w, ' ' + this.hexError + '   Backspace to correct   Esc cancel',
          this.hexError, 'Invalid hex', 'Invalid') : fit(w, ' Editing ' + field + '   ' + value, field + ' ' + value, value);
      } else if (edit) {
        lines = [header, active + edit, fit(w, actions + sample + '   Ctrl-G controls',
          actions + sample + '  Ctrl-G', actions + '   Ctrl-G controls', actions, ' X generate  V terrain  ' + themes + '  Ctrl-G')];
      } else if (room >= short.length) {
        lines = [header, active + fit(room, '  Tab/U next  # hex', short),
          fit(w, ' , . hue  R restore  ' + themes + '  X generate  V terrain  Ctrl-G controls',
            ' , . hue  R restore  ' + themes + '  Ctrl-G controls', ' , . hue  R restore  ' + themes,
            ' ,. hue  R restore  T' + undoKey)];
      } else {
        lines = [fit(w, sceneTitle + '  ' + themes, mode + '  ' + themes, header), active,
          fit(w, ' Tab/U next  # hex  R restore', ' Tab/U # hex R restore', 'Tab/U # R', '# R')];
      }
    }
    if (this.error && this.hex === null) {
      lines[2] = clip(' ' + this.error + '   ' + this.name, w);
      bar = this.nameConflict ? fit(w, ' N new name   Enter retry   Q discard', ' N new name  Q discard', 'N new name  Q', 'N Q') :
        fit(w, ' Check configuration folder   Enter retry   Q discard', ' Enter retry  Q discard', '↵ retry  Q', '↵ Q');
    }
    return {colours, lines, bar};
  }
}

// Send the sample through the same terminal parser and renderer as a chat.
// On wide terminals, leave the right side open so the artwork stays visible.
function colourSample(rows, width, cols = width ?? Infinity) {
  const panelWidth = width ?? (Number.isFinite(cols) && cols >= 80 ? 50 : 0);
  const fill = panelWidth ? ' '.repeat(panelWidth)+'\r' : '\x1b[2K';
  const panel = (rgb,line='') => '\x1b[48;2;'+rgb+'m'+fill+line;
  const visible = Math.max(0, rows - (width ? 3 : 0)); // Reserve the Studio footer.
  const chat = '46;50;60', input = '36;40;50';
  const prompt = panel(chat, fit(cols, ' › Show stars from 6 pm to 6 am.', ' › Show stars 6pm–6am', ' › Show stars', ' › Stars'));
  const title = cols >= 28 ? '  \x1b[1mEdited\x1b[22m  sky.js   \x1b[32m+1 \x1b[31m−1' : '  sky.js';
  const compact = cols < 46;
  const diff = [
    panel('60;25;34', compact ? '\x1b[31m' + fit(cols, '  − hour >= 20', '− 20–24', '−') :
      '   \x1b[31m8 − const stars = hour >= 20;'),
    panel('17;52;40', compact ? '\x1b[32m' + fit(cols, '  + hour >= 18 || hour < 6', '+ h >= 18 || h < 6', '+ 18–06', '+') :
      '   \x1b[32m8 + const stars = hour >= 18 || hour < 6;')
  ];
  const passed = '  \x1b[32m✓\x1b[39m ' + fit(cols-4, 'Both boundary tests passed.', 'Tests passed', 'Passed');
  const ask = panel(input, ' › \x1b[2m' + fit(cols-3, 'Ask Codex to do anything', 'Ask Codex'));
  const lines = visible < 15 || compact ?
    [...(visible >= 4 ? [prompt] : []), ...(visible >= 3 ? [title] : []), ...diff, passed, '', ask] :
    [panel(chat), prompt, panel(chat), '', title, '',
      '   \x1b[2m7\x1b[22m   const hour = now.getHours();', ...diff, '', passed, '', panel(input), ask, panel(input)];
  const top = 1 + Math.max(0, Math.min(visible-lines.length, Math.floor((rows-lines.length)/2)));
  return '\x1b[?7l\x1b['+top+';1H'+lines.slice(0,visible).join('\x1b[0m\r\n')+'\x1b[0m';
}
module.exports = {Studio, colourSample};
