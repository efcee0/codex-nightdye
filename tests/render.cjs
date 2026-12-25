'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {Terminal} = require('../terminal/vendor/xterm-headless.js');
const {Display} = require('../terminal/display.cjs');
const {actions, panel} = require('../terminal/controls.cjs');
const {colourSample} = require('../terminal/studio.cjs');
const {names, slugs, keys, space, mix, buildScene} = require('../terminal/art.cjs');
const {builtins, load, renderOptions} = require('../terminal/themes.cjs');

const sizes = [[60,18], [80,23], [100,56], [160,45], [215,35]];
const terminal = (cols, rows) => new Terminal({cols, rows, allowProposedApi:true});
const write = (term, text) => new Promise(resolve => term.write(text, resolve));
const channels = c => [c >> 16, (c >> 8) & 255, c & 255];
const peak = c => Math.max(...channels(c));

function screen(slug, cols, rows, options = {}) {
  return new Display(terminal(cols, rows), {
    preview:true, cycle:'Off', brightness:58, scene:slugs.indexOf(slug), ...options
  });
}

// Feed the ANSI stream to a second terminal, including the extra control row.
// This catches cursor, style and incremental redraw errors in the emitted bytes.
async function output(display) {
  const host = terminal(display.w, display.h + 1);
  await write(host, '\x1b[?1049h\x1b[?7l');
  const line = y => host.buffer.active.getLine(y);
  return {
    line,
    view:() => Array.from({length:display.h}, (_, y) => line(y).translateToString(true)).join('\n'),
    fg:(x,y) => line(y).getCell(x).getFgColor(),
    bg:(x,y) => line(y).getCell(x).getBgColor(),
    async render(time = 13) {
      const data = display.render(time);
      assert(data.length > 0, 'expected an updated frame');
      await write(host, data);
      assert.equal(display.render(time), '', 'unchanged frame should emit nothing');
    }
  };
}

test('Scene shortcuts are unique and space rotation excludes terrestrial scenes', () => {
  assert.equal(new Set(keys).size, slugs.length);
  for (const [key, slug] of Object.entries({
    1:'moonlake', 2:'pine', 3:'pinwheel', 4:'orion', y:'galaxy', o:'observatory', n:'nebula'
  })) {
    const index = slugs.indexOf(slug);
    assert.equal(keys[index], key);
    assert.equal(keys.indexOf(key), index);
    assert.equal(space.includes(index), ['galaxy', 'pinwheel', 'nebula', 'orion'].includes(slug));
  }
});

test('Every scene animates and identifies itself in the terminal status row', async () => {
  const display = screen('city', 100, 27, {brightness:78});
  const host = await output(display);
  for (const [index, name] of names.entries()) {
    display.options.scene = index;
    display.newScene();
    await host.render(12);
    await host.render(12.8);
    assert(host.line(display.h).translateToString(true).includes(name), name);
  }
});

test('Animation preserves truecolour, bold text, spaces, wide glyphs and activity', async () => {
  const display = screen('city', 100, 27, {brightness:78});
  const host = await output(display);
  const prompt = 'Review the changes  in  this project';
  const middle = 'Keep   this   clear'; // Across the centre of Pinwheel Galaxy.
  await write(display.term, '\x1b[1;3H\x1b[1;38;2;128;242;169m' + prompt +
    '\x1b[0m\x1b[4;2HThinking (2s • esc to interrupt)\x1b[10;4H漢字\x1b[14;64H' + middle);
  for (const index of names.keys()) {
    display.options.scene = index;
    display.newScene();
    display.read();
    assert.equal(display.activity, 'Thinking');
    for (const time of [13, 14, 15, 16]) {
      await host.render(time);
      assert.equal(host.line(0).translateToString(false, 2, 2 + prompt.length), prompt);
      assert.equal(host.fg(2, 0), 0x80f2a9);
      assert(host.line(0).getCell(2).isBold());
      assert.equal(host.line(9).translateToString(false, 3, 7), '漢字');
      assert.equal(host.line(13).translateToString(false, 63, 63 + middle.length), middle);
    }
  }
});

function light(colour) {
  const [r,g,b] = channels(colour).map(n => n / 255)
    .map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  return .2126*r + .7152*g + .0722*b + .05;
}

test('Chat and diff panels blend with every scene while text keeps 4.5:1 contrast', async () => {
  const cols = 96, rows = 23;
  const display = screen('galaxy', cols, rows, {brightness:100});
  const cell = (x,y) => display.previous[y*cols + x];
  await write(display.term, colourSample(rows));
  await write(display.term, '\x1b[1;1H\x1b[7mInverse\x1b[0m \x1b[38;2;0;0;46;48;2;99;168;248mBadge\x1b[0m');
  await write(display.term, '\x1b[2;1H\x1b[38;5;240m' + '.'.repeat(cols) + '\x1b[0m');
  display.read();
  const chat = new Set();
  for (const [index, name] of names.entries()) {
    display.options.scene = index;
    display.newScene();
    for (const time of [13, 17, 22]) {
      display.render(time);
      assert.deepEqual([cell(0,0).b, cell(0,0).f], [0xeaeef8, 0x070b17]);
      assert.deepEqual([cell(8,0).b, cell(8,0).f], [0x63a8f8, 0x00002e]);
      for (let x = 0; x < cols; x++) {
        const grey = channels(cell(x,5).b);
        chat.add(cell(x,5).b);
        assert(Math.max(...grey) - Math.min(...grey) < 30, name);
        const [r,g,b] = channels(cell(x,11).b);
        const [r2,g2,b2] = channels(cell(x,12).b);
        assert(r > Math.max(g,b) && g2 > Math.max(r2,b2), name);
        assert.equal(cell(x,4).ch, ' ');
        assert.equal(cell(x,11).ch, display.content[11*cols+x].ch);
      }
      assert.equal(cell(3,11).f, 0xff8794);
      assert.equal(cell(3,12).f, 0x80e4b0);
      for (const [i,source] of display.content.entries()) {
        if (source.ch === ' ') continue;
        const {f,b} = display.previous[i];
        const ratio = light(f) / light(b);
        assert(Math.max(ratio, 1/ratio) >= 4.5, name + ' cell ' + i);
      }
    }
  }
  assert(chat.size > 10, 'chat panels should reflect the artwork');
  display.options.plain = true;
  display.render(13);
  assert.deepEqual([cell(0,5).b, cell(0,11).b, cell(0,12).b, cell(0,1).f],
    [0x2e323c, 0x3c1922, 0x113428, 0x585858]);
});

test('UI themes recolour existing text, menus and diffs without changing syntax or selections', async () => {
  const ui = {
    background:0x09050f, foreground:0xfff4df, accent:0xf0b9ff, panel:0x231929,
    added:0x75ffca, removed:0xff8b9b, muted:0xb3a3cd
  };
  const display = screen('pine', 91, 27, {brightness:0, ui, speed:1});
  const {options, h:rows} = display;
  const {line, fg, bg, render} = await output(display);
  await write(display.term, [
    'A\x1b[2mB\x1b[0;90mC\x1b[34mD\x1b[96mE\x1b[31mF\x1b[92mG',
    '\x1b[48;2;46;50;60mChat',
    '\x1b[48;2;60;25;34;31mRemove',
    '\x1b[48;2;17;52;40;32mAdd',
    '\x1b[38;2;180;241;255mX\x1b[38;5;227mY',
    '\x1b[7mX\x1b[0;38;2;0;0;46;48;2;99;168;248mY',
    '\x1b[38;2;22;22;22;48;2;22;22;22mZ'
  ].join('\x1b[0m\r\n'));
  display.read();
  await render();
  assert.deepEqual(Array.from({length:7}, (_,i) => fg(i,0)),
    [ui.foreground, ui.muted, ui.muted, ui.accent, ui.accent, ui.removed, ui.added]);
  assert.equal(bg(0,0), ui.background);
  assert.equal(bg(0,1), ui.panel);
  assert.equal(bg(0,2), mix(ui.panel, ui.removed, .18));
  assert.equal(bg(0,3), mix(ui.panel, ui.added, .18));
  assert.deepEqual([fg(0,4), fg(1,4)], [0xb4f1ff, 0xffff5f]);
  assert.deepEqual([fg(0,5), bg(0,5), fg(1,5), bg(1,5)], [0x070b17, 0xeaeef8, 0x00002e, 0x63a8f8]);
  assert.equal(fg(0,6), bg(0,6));
  assert.deepEqual([fg(1,rows), bg(1,rows)], [ui.accent, ui.panel]);

  // No new PTY output or explicit buffer reads between these frames.
  options.ui = {...ui, accent:0x7ae0ff, foreground:0xe0e0ff};
  display.menu = true;
  await render();
  const lines = Array.from({length:rows}, (_,y) => line(y).translateToString());
  const title = lines.findIndex(text => text.includes('NIGHTDYE'));
  assert(title >= 0);
  const x = lines[title].indexOf('NIGHTDYE');
  assert.deepEqual([fg(x,title), bg(x,title), fg(1,rows)], [options.ui.accent, ui.panel, options.ui.accent]);
  display.menu = false;
  options.brightness = 80;
  await render();
  assert.equal(fg(0,0), options.ui.foreground);
  assert.notEqual(bg(0,1), ui.panel);
  options.plain = true;
  await render();
  assert.deepEqual([fg(0,0), fg(3,0), bg(0,1)], [0xeaeef8, 0x86b4ff, 0x2e323c]);

  // Low-contrast text gains contrast while deliberate masks stay hidden.
  options.plain = false;
  options.brightness = 0;
  options.ui = {...ui, background:0, panel:0, accent:0, foreground:0x2e323c};
  await render();
  assert(fg(0,1) >= 0x757575 && fg(1,rows) >= 0x757575);
  assert.equal(fg(0,6), bg(0,6));
  options.ui = undefined;
  await render();
  assert.equal(fg(0,0), 0xeaeef8);
});

// Each terminal cell stores a pair of vertically adjacent RGB pixels.
// Both the raw painter and the display reuse their buffers between frames.
function pixels(w, h, cell) {
  const result = new Uint32Array(w*h*2);
  for (let i = 0; i < w*h; i++) {
    const {ch, f, b} = cell(i);
    assert([' ', '▀', '▄'].includes(ch));
    const j = i + Math.floor(i/w)*w;
    result[j] = ch === '▀' ? f : b;
    result[j+w] = ch === '▄' ? f : b;
  }
  return result;
}

function frame(display, time) {
  display.render(time);
  return pixels(display.w, display.h, i => display.previous[i]);
}

function animatedFrame(slug, w, h) {
  const display = screen(slug, w, h);
  const first = frame(display, 13);
  assert.equal(display.render(13), '');
  assert.notDeepEqual(first, frame(display, 14));
  assert.deepEqual(first, frame(display, 29));
  display.options.plain = true;
  assert(frame(display, 14).every(c => c === 0));
  return first;
}

for (const slug of ['pine', 'observatory']) {
  test(names[slugs.indexOf(slug)] + ' keeps the focal point, terrain and quiet text area across sizes', () => {
    for (const [w,h] of sizes) {
      const image = animatedFrame(slug, w, h);
      assert(image.some((c,i) => i%w > .68*w && i < w*h && peak(c) > 100), 'subject');
      assert(image.some((c,i) => i%w < .55*w && Math.floor(i/w) > 1.55*h && peak(c) > 32), 'terrain');
      const stars = image.filter((c,i) => i%w < .4*w && i < w*h && peak(c) > 70);
      assert(stars.length < .01*.4*w*h, 'quiet upper left');
    }
  });
}

test('Pixel Nebula loops with a limited palette and mostly black sky', () => {
  for (const [w,h] of [[60,18], [80,23], [120,30], [160,45], [205,62]]) {
    const image = animatedFrame('nebula', w, h);
    const black = image.filter(c => c === 0).length / image.length;
    assert(black > .4 && black < .9);
    assert(new Set(image).size <= 32);
  }
});

test('Pinwheel Galaxy rotates ASCII stars around a warm core and leaves the left edge dark', () => {
  for (const [w,h] of sizes) {
    const display = screen('pinwheel', w, h);
    display.render(13);
    const first = display.previous.slice();
    assert.equal(display.render(13), '');
    assert(first.every(c => /^[ -~]$/.test(c.ch)));
    const left = first.filter((_,i) => i%w < w*.3);
    assert(left.every(c => c.b === 0));
    assert(left.filter(c => c.ch !== ' ').length < left.length*.01);
    const stars = first.filter(c => c.ch !== ' ');
    assert(stars.some(c => c.b > 0 && (c.f >> 16) > 125 && c.ch === '@'));
    assert(stars.some(c => (c.f >> 16)+15 < ((c.f >> 8)&255)));
    assert(stars.some(c => (c.f >> 16) > ((c.f >> 8)&255)+15 && (c.f&255) > (c.f >> 16)));
    display.render(17);
    assert(first.filter((c,i) => c.ch !== display.previous[i].ch).length > stars.length/2);
    display.render(29);
    assert.deepEqual(display.previous, first);
    display.options.plain = true;
    display.render(14);
    assert(display.previous.every(c => c.ch === ' ' && c.b === 0));
  }
});

test('Wide Preview keeps the sample diff beside the Pinwheel core', async () => {
  for (const [cols, rows] of [[80,23], [120,33]]) {
    const display = screen('pinwheel', cols, rows, {brightness:86});
    const host = await output(display);
    await host.render(17);
    const art = host.view().split('\n');
    await write(display.term, colourSample(rows, undefined, cols));
    display.read();
    await host.render(17);
    const chat = host.view().split('\n');
    const row = chat.findIndex(line => line.includes('+ const stars'));
    assert(chat[row]?.includes('hour < 6;'));
    // One extra cell of padding separates art from the edge of the panel.
    assert(art[row].slice(51).trim());
    assert.equal(chat[row].slice(51), art[row].slice(51));
  }
});

function moonlake(w, h, options) {
  const draw = buildScene(w, h, slugs.indexOf('moonlake'), options);
  return time => {
    const {pixels:isPixelArt, glyph, ink, color} = draw(time);
    assert(isPixelArt);
    return pixels(w, h, i => ({ch:glyph[i] || ' ', f:ink[i], b:color[i]}));
  };
}

test('Moonlake seeds reproduce across sizes with a visible moon and seamless water motion', () => {
  const options = {seed:'valley ☾', colors:[0x77eebb, 0xb899ef, 0xffcc88]};
  for (const [w,h] of [[1,1], [1,32], [80,1], ...sizes]) {
    const draw = moonlake(w, h, options);
    const first = draw(13);
    const next = draw(14);
    assert.deepEqual(first, draw(13));
    assert.deepEqual(first, draw(29));
    assert.deepEqual(first, moonlake(w, h, options)(13));
    assert(first.every(c => c <= 0xffffff));
    if (w === 1 || h === 1) continue;
    assert(first.some((c,i) => i < w*h && i%w > w/2 && peak(c) > 160), 'moon visible');
    assert(first.some((c,i) => i >= w*h*1.5 && c !== next[i]), 'moving lake');
    const start = draw(0), end = draw(15.999999);
    assert(start.filter((c,i) => c !== end[i]).length < .01*start.length, 'seamless loop');
    const other = moonlake(w, h, {...options, seed:'hills'})(13);
    assert(first.filter((c,i) => c !== other[i]).length > .35*first.length, 'different landscape');
  }
});

test('Moonlake responds to each palette colour and supports plain text', () => {
  const defaults = moonlake(96, 32)(13);
  const explicit = {seed:'moonlake', colors:[0x68acff, 0xc68cff, 0xffda96]};
  assert.deepEqual(defaults, moonlake(96, 32, explicit)(13));
  for (let index = 0; index < 3; index++) {
    const colors = explicit.colors.slice();
    colors[index] = 0x65ebdc;
    const changed = moonlake(96, 32, {...explicit, colors})(13);
    assert(defaults.filter((c,i) => c !== changed[i]).length > 100, 'palette colour ' + index);
  }
  assert(animatedFrame('moonlake', 96, 32).some(c => peak(c) > 100));
});

test('Live controls keep shortcuts and the highlighted theme visible in short terminals', async () => {
  const saved = Array.from({length:16}, (_, i) => 'saved-' + i);
  const names = ['default', ...builtins, ...saved];
  for (const [cols, rows] of [[24, 5], [32, 12], [40, 12], [80, 23]]) {
    const display = screen('moonlake', cols, rows, {preview:false, theme:'lagoon', state:'Idle'});
    const host = await output(display);
    const {render, view} = host;
    display.menu = true;
    await render();
    assert.match(view(), /T  Themes/);
    assert.match(view(), /X  Generate/);
    display.focus = '\t';
    await render();
    assert.match(view(), /› +Tab +(?:Activity|State) +Idle/);
    assert.match(view(), /Esc/);
    display.focus = 't';
    display.themePicker = {names, active:'lagoon', width:40, index:1, builtinCount:1 + builtins.length};
    await render();
    assert.match(view(), /› lagoon +(?:Active|\*)/);
    assert.match(view(), /Enter.*E Edit.*Esc/);
    assert(inset(display, host).flat().some(cell => /[▀▄]/.test(cell.ch)), 'compact Moonlake preview');
    if (rows >= 12) assert.equal(view().match(/█/g)?.length, 5, 'all five swatches should fit');
    display.themePicker.index = names.length - 1;
    await render();
    assert.match(view(), /› saved-15/);
    assert.doesNotMatch(view(), /› lagoon/);
  }
});

test('Browsing themes repaints the artwork, existing chat, swatches and settings before applying', async () => {
  const display = screen('moonlake', 100, 27, {preview:false, state:'Idle'});
  const {render, view, fg, bg} = await output(display);
  await write(display.term, 'A\x1b[34mB\x1b[0m');
  display.read(); // No new child output while the picker is open.
  display.menu = true;
  const themes = ['default', ...builtins];
  display.themePicker = {names:themes, active:'lagoon', width:40, index:1, builtinCount:themes.length};
  for (const name of ['lagoon', 'solstice']) {
    display.themePicker.index = themes.indexOf(name);
    const options = renderOptions(load(name));
    display.options = {...display.options, ...options};
    display.newScene();
    await render();
    const text = view();
    assert(text.includes('› ' + name));
    assert.match(text, /lagoon +Active/);
    assert(text.includes(names[options.scene]));
    assert(text.includes(options.brightness + '%'));
    assert(text.includes(options.speed.toFixed(2) + '×'));
    const {ui} = options;
    assert.deepEqual([fg(0,0), fg(1,0)], [ui.foreground, ui.accent]);
    const colours = new Set();
    text.split('\n').forEach((line, y) => {
      for (const block of line.matchAll(/█/g)) colours.add(fg(block.index, y));
    });
    for (const role of ['foreground', 'accent', 'muted', 'added', 'removed']) {
      assert(colours.has(ui[role]), name + ' swatch for ' + role);
    }
    const x = display.w - 1;
    assert.equal(bg(x,0), mix(ui.background, display.paint(13).color[x], options.brightness / 100));
  }
  // A setting change in the same theme must refresh without a new scene or chat output.
  Object.assign(display.options, {brightness:0, speed:1.2, paused:true});
  await render();
  assert.match(view(), /Brightness +0%/);
  assert.match(view(), /Speed +1\.20?×/);
  assert.match(view(), /Motion +Paused/);
  assert.equal(bg(display.w - 1,0), display.options.ui.background);
});

// Inspect only the inset. Neither the chat behind the menu nor the palette
// swatches should be enough for the live preview test to pass.
function inset(display, host) {
  const {rows, width, preview} = panel(display);
  assert(preview, 'expected artwork inside the menu');
  assert(preview.x >= 0 && preview.x + preview.width <= width);
  assert(preview.y > 0 && preview.y + preview.height < rows.length);
  const title = display.themePicker ? 'THEMES' : 'NIGHTDYE';
  const header = host.view().split('\n').findIndex(line => line.includes(title));
  assert(header >= 0);
  const left = host.line(header).translateToString().indexOf(title) - rows[0].text.indexOf(title);
  return Array.from({length:preview.height}, (_, dy) => {
    const row = host.line(header + preview.y + dy);
    return Array.from({length:preview.width}, (_, dx) => {
      const cell = row.getCell(left + preview.x + dx);
      return {ch:cell.getChars(), f:cell.getFgColor(), b:cell.getBgColor()};
    });
  });
}

test('Themes renders an animated scene and a coloured sample diff inside the menu', async () => {
  for (const cols of [40, 80]) {
    const display = screen('moonlake', cols, 23, {preview:false, state:'Idle'});
    const host = await output(display);
    display.menu = true;
    const lagoon = load('lagoon');
    const dusk = {...lagoon, name:'dusk', seed:'dusk'}; // Same scene and palette, different terrain.
    display.themePicker = {names:['default', ...builtins, 'dusk'], active:'default', width:40, builtinCount:4};
    for (const theme of [lagoon, dusk, load('solstice')]) {
      display.themePicker.index = display.themePicker.names.indexOf(theme.name);
      Object.assign(display.options, renderOptions(theme));
      display.newScene();
      await host.render(13);
      assert.match(host.view(), /LIVE PREVIEW/);
      const sample = inset(display, host);
      const lines = sample.map(row => row.map(cell => cell.ch).join(''));
      const {ui, brightness, scene, landscape} = display.options;
      assert.match(lines.join('\n'), /› Add more stars.*Edited sky\.js.*✓ Tests passed/s);
      for (const [marker, ink] of [['− stars', ui.removed], ['+ stars', ui.added]]) {
        const y = lines.findIndex(line => line.includes(marker));
        assert(y >= 0, marker);
        assert.equal(sample[y][lines[y].indexOf(marker)].f, ink);
      }
      // Match actual thumbnail pixels, including the selected palette and seed.
      const frame = buildScene(sample[0].length, sample.length, scene, landscape)(13);
      const art = sample.flat().filter(({ch, f, b}, i) => frame.glyph[i] && ch === frame.glyph[i] &&
        f === mix(ui.background, frame.ink[i], brightness / 100) &&
        b === mix(ui.background, frame.color[i], brightness / 100));
      assert(art.length > frame.glyph.length * .15, theme.name + ' artwork');
      await host.render(14);
      const moving = inset(display, host);
      assert.notDeepEqual(moving, sample);
      display.options.paused = true;
      await host.render(14); // While paused, the launcher keeps the same animation time.
      assert.deepEqual(inset(display, host), moving);
      display.options.brightness = 0;
      await host.render(14);
      assert(!inset(display, host).flat().some(cell => /[▀▄]/.test(cell.ch)));
    }
    display.themePicker = null;
    await host.render();
    assert.doesNotMatch(host.view(), /sky\.js|LIVE PREVIEW/);
  }
});

test('The picker starts with four scenes and expands to all shortcuts at common widths', async () => {
  for (const cols of [40, 80, 120]) {
    const display = screen('moonlake', cols, 23, {speed:0.8});
    const host = await output(display);
    await host.render();
    const status = host.line(display.h).translateToString(true);
    assert.match(status, /T Themes.*C sample.*Ctrl-G controls.*Q quit/);
    if (cols >= 80) assert.match(status, /Moonlake.*X generate/);
    if (cols >= 120) assert.match(status, /›1 Moonlake.*2 Ember Pine.*3 Pinwheel Galaxy.*4 Orion Nebula/);
    display.menu = true;
    await host.render();
    const initial = host.view();
    assert.match(initial, /› +T  Themes/);
    assert.match(initial, /↑↓.*Enter.*Esc/);
    assert.doesNotMatch(initial, /Rotate/i);
    const scenes = text => names.filter((name, i) => text.includes(keys[i].toUpperCase() + '  ' + name));
    assert.equal(scenes(initial).length, 4);
    assert.match(initial, /1  Moonlake.*2  Ember Pine.*3  Pinwheel Galaxy.*4  Orion Nebula/s);
    assert.match(initial, /All 17 backgrounds/);
    assert.match(initial, /X  Generate background/);
    display.focus = 'x';
    await host.render();
    assert.match(host.view(), /› +X  Generate/);
    display.focus = 't';
    display.expanded = true;
    await host.render();
    const expanded = host.view();
    assert.match(expanded, /X  Generate background/);
    assert.deepEqual(scenes(expanded), names);
    assert.doesNotMatch(expanded, /Rotate/i);
    display.expanded = false;
    await host.render();
    assert.equal(host.view(), initial);
  }
});

test('Focused starter and gallery rows show unobstructed artwork and temporary adjustments', async () => {
  for (const [cols, rows] of [[40,11], [80,23]]) {
    const display = screen('moonlake', cols, rows, {...renderOptions(load('lagoon')), preview:false, state:'Idle'});
    const host = await output(display);
    display.menu = display.hovering = true;
    for (const [expanded, scene] of [[false,'moonlake'], [true,'observatory']]) {
      display.expanded = expanded;
      display.options.scene = slugs.indexOf(scene);
      display.focus = keys[display.options.scene];
      display.newScene();
      await host.render();
      const view = host.view();
      assert(view.includes(names[display.options.scene]));
      assert.match(view, /↑↓ Move.*Enter Use.*Esc/);
      if (!expanded) assert.match(view, /1  Moonlake.*2  Ember Pine.*3  Pinwheel Galaxy.*4  Orion Nebula.*All 17/s);
      const art = inset(display, host);
      const {brightness, ui, landscape} = display.options;
      const frame = buildScene(art[0].length, art.length, display.options.scene, landscape)(13);
      assert(art.length >= 4);
      for (const [i, cell] of art.flat().entries()) {
        assert.equal(cell.b, mix(ui.background, frame.color[i], brightness/100));
        assert.equal(cell.ch, frame.glyph[i] && frame.ink[i] ? frame.glyph[i] : ' ');
      }
      await host.render(15);
      assert.notDeepEqual(inset(display, host), art);
      Object.assign(display.options, {brightness:100, speed:2.5, paused:true});
      await host.render(16);
      assert.match(host.line(rows).translateToString(true), /Preview.*−\+ 100%.*\[\] 2\.50×.*P resume/);
    }
  }
});

test('Long names keep their suffix and errors replace unavailable actions', async () => {
  const names = ['a'.repeat(36) + '-001', 'a'.repeat(36) + '-002'];
  for (const [cols, rows] of [[40,11], [80,23]]) {
    const display = screen('pinwheel', cols, rows, {preview:false, state:'Idle', theme:names[0]});
    const host = await output(display);
    const bar = () => host.line(rows).translateToString(true);
    await host.render();
    for (const state of ['Idle', 'Thinking', 'Working', 'Waiting']) {
      if (state !== 'Idle') {
        display.activity = display.options.state = state;
        await host.render();
      }
      assert(bar().includes(state));
      assert.match(bar(), /a.*-001.*\^G controls/);
    }
    display.menu = true;
    await host.render();
    assert.match(host.view(), /Themes +a+…a+-001/);
    display.themePicker = {names, index:1, active:names[0], builtinCount:0, width:55};
    display.options.theme = names[1];
    display.saveError = true;
    await host.render();
    assert.doesNotMatch(bar(), /Settings not saved/);
    assert.match(host.view(), /a.*-001.*› a.*-002/s);
    assert.match(bar(), /a.*-002/);
    display.themePicker.error = 'Theme unavailable';
    display.options.theme = names[0]; // Main restores the original while the row is broken.
    await host.render();
    assert.match(host.view(), /Theme unavailable · Check JSON file.*↑↓.*Esc/s);
    assert.doesNotMatch(host.view(), /Enter|Edit|LIVE PREVIEW/);
    assert.match(bar(), /-002.*Theme unavailable/);
    assert.doesNotMatch(bar(), /001|Apply|will be saved/);
  }
});

test('Only busy activities offer reactive speed, and errors take priority over undo notices', async () => {
  const display = screen('moonlake', 40, 11, {state:'Idle', theme:'a'.repeat(40)});
  const hasBusy = () => actions(display).some(item => item.key === 'a');
  assert(!hasBusy());
  display.options.preview = false;
  for (const state of ['Idle','Thinking','Working','Waiting']) {
    display.options.state = state;
    assert.equal(hasBusy(), ['Thinking','Working'].includes(state));
  }
  display.menu = true;
  display.focus = 'z';
  display.undoReset = 'Waiting';
  display.notice = 'Waiting reset · Z undo';
  const host = await output(display);
  const bar = () => host.line(display.h).translateToString(true);
  await host.render();
  assert.match(host.view(), /› +Z  Undo reset Waiting/);
  assert.match(bar(), /Waiting reset · Z undo/);
  display.saveError = true;
  await host.render();
  assert.match(bar(), /Settings not saved · This session only/);
  assert.doesNotMatch(bar(), /undo/);
  display.menu = false;
  display.studio = {footer:() => ({bar:'Enter save', lines:[], colours:[]})};
  display.notice = 'Previous draft restored';
  await host.render();
  assert.match(bar(), /Previous draft restored/);
  display.notice = '';
  await host.render();
  assert.match(bar(), /Enter save/);
});
