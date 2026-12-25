'use strict';

const {version} = require('../package.json');
const {names, keys, starters, gallery, accents} = require('./art.cjs');

const clip = (s, n) => n < 1 ? '' : s.length <= n ? s : s.slice(0, n - 1) + '…';
// Saved themes often share a prefix. Preserve the distinguishing suffix.
function shortName(s, n) {
  if (s.length <= n || n < 3) return clip(s, n);
  const split = Math.floor(n / 2);
  return s.slice(0, split) + '…' + s.slice(split + 1 - n);
}
const speed = o => (o.speed ?? 1).toFixed(2) + '×';
const motion = o => o.paused ? 'Paused' : 'Playing';

// The same actions drive the list, keyboard focus and the Enter shortcut.
function actions({options:o, studio, expanded, undoReset}) {
  const items = [
    {key:'t', label:'Themes', value:o.theme || 'default', verb:'Open'},
    {key:'x', label:'Generate background', verb:'Open'}
  ];
  for (const i of expanded ? gallery : starters) {
    items.push({key:keys[i], label:names[i], scene:i, verb:'Use'});
  }
  items[2].section = 'BACKGROUNDS';
  items.push({key:'l', label:expanded ? 'Show starters' : 'All ' + gallery.length + ' backgrounds', verb:'Show'});
  if (expanded) return items;

  items.push(
    {key:'+', hint:'− +', label:'Brightness', value:o.brightness + '%', section:'ADJUSTMENTS'},
    {key:']', hint:'[ ]', label:'Speed', value:speed(o)},
    {key:'p', label:'Motion', value:motion(o)}
  );
  if (!studio) {
    if (!o.preview && ['Thinking', 'Working'].includes(o.state)) {
      items.push({key:'a', label:'Speed up when busy', value:o.reactive ? 'On' : 'Off'});
    }
    items.push({key:'0', label:'Plain text', value:o.plain ? 'On' : 'Off'});
  }
  if (!o.preview) {
    items.push(
      {key:'\t', hint:'Tab', label:'Activity', value:o.state, section:'CODEX', verb:'Next'},
      undoReset && undoReset === o.state ? {key:'z', label:'Undo reset ' + o.state, verb:'Undo'} :
        {key:'d', label:'Reset ' + o.state, verb:'Reset'}
    );
  } else if (!studio?.live) {
    items.push({key:'c', label:'Sample chat', value:o.sample ? 'On' : 'Off'});
  }
  return items;
}

// Keep the focused action and the way out visible even in a short terminal.
function windowed(rows, count, showingScene) {
  const i = rows.findIndex(row => row.selected);
  let first = Math.max(0, i - Math.floor(count / 2));
  // Keep the four starters together with L when they fit.
  if (showingScene && count >= starters.length + 1 && i < 2 + starters.length) {
    first = Math.min(2, Math.max(first, 2 + starters.length + 1 - count));
  }
  first = Math.min(first, Math.max(0, rows.length - count));
  return rows.slice(first, first + count);
}

function panel(screen) {
  const {w, h, options:o, themePicker:picker, studio, expanded, focus} = screen;
  const width = Math.min(w, Math.max(40, picker?.width || 0));
  const narrow = width < 32;
  const pad = width < 38 ? 1 : 2;
  const room = width - pad * 2;
  function line(label, value = '') {
    const right = clip(String(value), room);
    const left = clip(label, room - right.length - (right ? 1 : 0));
    return ' '.repeat(pad) + left.padEnd(Math.max(0, room - right.length)) + right;
  }
  const title = (label, value) => ({text:line(label, value), heading:true});
  if (picker) return themes();

  const items = actions(screen);
  const current = items.find(item => item.key === focus) || items[0];
  // Reserve a strip of unobstructed artwork even when the controls cover
  // the whole terminal. Leave room for the four starters and L at 40×12.
  const showingScene = current.scene !== undefined;
  const height = showingScene && room >= 8 && h >= 6 ?
    Math.min(8, Math.floor((h - 2) / 2), Math.max(2, h - 7)) : 0;
  const slots = Math.max(1, h - height - 2);
  const mode = showingScene ? (o.preview ? 'Preview' : o.state) : studio ? (studio.generating ? 'Generator' : 'Studio') :
    o.preview ? 'Preview' : screen.saveError ? 'Save failed' : 'Autosave on';
  const position = (items.indexOf(current) + 1) + '/' + items.length;
  const status = slots < items.length ? (room >= 33 ? mode + '  ' : '') + position : narrow ? '' : mode;
  const header = title('NIGHTDYE ' + version, status);
  const sections = items.filter(item => item.section).length;
  const hasGroups = slots >= items.length + sections;
  const spaced = !expanded && slots >= items.length + sections * 2;
  const compact = {x:'Generate', a:'Busy speed', l:expanded ? 'Show starters' : 'All backgrounds'};
  if (width < 25 && o.state?.length > 6) compact['\t'] = 'State';
  const rows = [];
  for (const item of items) {
    if (hasGroups && item.section) {
      if (spaced) rows.push({text:''});
      rows.push(title(item.section));
    }
    const selected = current === item;
    const key = item.hint || item.key.toUpperCase();
    const mark = item.scene === o.scene && !o.plain ? (screen.hovering ? 'Preview' : '✓') : '';
    const value = item.value ?? mark;
    const prefix = (selected ? '› ' : '  ') + key.padStart(narrow ? 1 : 3) + '  ';
    const label = (width < 34 && compact[item.key]) || item.label;
    const maxValue = room - prefix.length - label.length - 1;
    const suffix = item.key === 't' ? shortName(value, maxValue) : mark === 'Preview' && maxValue < mark.length ? '' : value;
    rows.push({text:line(prefix + label, suffix), selected});
  }
  const adjust = ['+',']'].includes(current.key);
  const hint = adjust ? '←→ Adjust' : 'Enter ' + (current.verb || 'Toggle');
  const footer = width < 38 ? '↑↓ ' + (adjust ? '←→ Adjust' : 'Enter') + '  Esc' :
    '↑↓ Move   ' + hint + '   Esc ' + (expanded ? 'Back' : 'Close');
  const body = windowed(rows, slots, showingScene);
  if (h >= 2) body.unshift(header);
  let preview;
  if (height) {
    preview = {x:pad, y:body.length, width:room, height};
    for (let i = 0; i < height; i++) body.push({text:''});
  }
  if (h >= 3) body.push(title(footer));
  return {width, rows:body, preview};

  function themes() {
    const {names:list, index, active, builtinCount, error, warning} = picker;
    const problem = error === 'Theme unavailable' && room >= 35 ? 'Theme unavailable · Check JSON file' : error;
    const header = title(problem || warning || 'THEMES', error || warning ? '' : (index + 1) + ' / ' + list.length);
    const action = studio ? 'Load' : o.preview ? 'Try' : 'Apply';
    const footer = error ? (narrow ? '↑↓ Move  Esc' : '↑↓ Choose another   Esc Back') :
      width >= 38 ? '↑↓  Enter ' + action + '  E Edit  Esc Back' :
      width >= 23 ? '↑↓ Enter  E Edit  Esc' : '↑↓ Enter E Esc';
    const details = [];
    if (!error && h >= 7) {
      const scene = o.plain ? 'Plain text' : names[o.scene];
      if (h >= 11) {
        const label = room < 23 ? 'Live' : narrow ? 'Preview' : 'LIVE PREVIEW';
        details.push(title(label, scene));
        const ui = screen.ui;
        const colours = ui ? [ui.foreground, ui.accent, ui.muted, ui.added, ui.removed] :
          [0xeaeef8, accents[o.scene], 0x99a4bb, 0x80e4b0, 0xff8794];
        const labels = width < 39 ? ['T','A','M','+','−'] : ['Text','Accent','Muted','+','−'];
        const swatches = new Map();
        let text = ' '.repeat(pad);
        for (const [i, role] of labels.entries()) {
          swatches.set(text.length, colours[i]);
          text += '█ ' + role + (width < 26 ? ' ' : '  ');
        }
        details.push({text, swatches});
        if (h >= 16) {
          details.push({text:line('− +  Brightness', o.brightness + '%')},
            {text:line('[ ]  Speed', speed(o))},
            {text:line(' P   Motion', motion(o))});
        } else {
          const values = '−+ ' + o.brightness + '%  [] ' + speed(o);
          details.push({text:line(values, narrow ? (o.paused ? 'P ‖' : 'P ▶') : 'P ' + motion(o))});
        }
      } else {
        details.push(title(scene, o.brightness + '%  ' + (o.paused ? 'Paused' : speed(o))));
      }
    }
    // Keep a scrollable list above the miniature. Give tall terminals more
    // names, and reclaim unused list rows for the scene when there are few.
    const available = h - 2 - details.length;
    const canPreview = !error && room >= 8 && h >= 5;
    const visible = Math.max(1, Math.min(4, Math.floor((h - 2) / 3)));
    const count = Math.min(10, list.length, Math.max(visible, available - (canPreview ? 9 : 0)));
    const first = Math.max(0, Math.min(index - Math.floor(count / 2), list.length - count));
    const rows = list.slice(first, first + count).map((name, n) => {
      const selected = first + n === index;
      const type = name === active ? (studio ? 'Draft' : 'Active') :
        first + n < builtinCount ? 'Built-in' : 'Saved';
      const tag = selected && error ? '!' : narrow ? (name === active ? '*' : '') : type;
      const label = shortName(name, room - 2 - (tag ? tag.length + 1 : 0));
      return {text:line((selected ? '› ' : '  ') + label, tag), selected};
    });
    if (h >= 2) rows.unshift(header);
    let preview;
    if (canPreview) {
      const gap = available - count > 9 ? 1 : 0;
      if (gap) rows.push({text:''});
      if (details.length) rows.push(details.shift());
      const height = Math.min(12, available - count - gap);
      preview = {x:pad, y:rows.length, width:room, height, sample:true};
      for (let i = 0; i < height; i++) rows.push({text:''});
    }
    rows.push(...details);
    if (h >= 3) rows.push(title(footer));
    return {width, rows, preview};
  }
}

module.exports = {actions, panel, shortName, speed};
