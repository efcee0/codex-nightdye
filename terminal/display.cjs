'use strict';
const {panel, shortName, speed} = require('./controls.cjs');
const {names,keys,starters,accents,buildScene,tint,mix}=require('./art.cjs');
const palette=[0x1b1f2a,0xff8794,0x80e4b0,0xffd582,0x86b4ff,0xdca8ff,0x83dcff,0xe7eaf1,
               0x99a4bb,0xffa49f,0x99fac3,0xffe5b4,0xa3c9ff,0xf1beff,0xbbf0ff,0xffffff];
for(const r of [0,95,135,175,215,255])for(const g of [0,95,135,175,215,255])for(const b of [0,95,135,175,215,255])palette.push((r<<16)|(g<<8)|b);
for(let i=0;i<24;i++)palette.push(0x010101*(8+i*10));
const CSI='\x1b[';
const foreground=n=>CSI+'38;2;'+(n>>16)+';'+((n>>8)&255)+';'+(n&255)+'m';
const background=n=>CSI+'48;2;'+(n>>16)+';'+((n>>8)&255)+';'+(n&255)+'m';
const move=(x,y)=> CSI+(y+1)+';'+(x+1)+'H';
const base=0x070b17, text=0xeaeef8;
const blank={ch:' ',style:'',fg:text,bg:-1,width:1};

// Terminal cells carry colours rather than chat/diff labels. For custom
// themes, tint dark red and green panels with the corresponding diff ink.
const grey=c=>Math.round(.213*(c>>16)+.715*((c>>8)&255)+.072*(c&255))*0x010101;
function panelColour(bg,scene,ui,brightness){
  const wash=mix(grey(scene),scene,.25);
  if(ui){
    const r=bg>>16,g=(bg>>8)&255,b=bg&255;
    const panel=r>=Math.max(g,b)+12?mix(ui.panel,ui.removed,.18):
                g>=Math.max(r,b)+12?mix(ui.panel,ui.added,.18):ui.panel;
    return mix(panel,wash,.25*brightness);
  }
  return mix(mix(grey(bg),bg,1.5),wash,.32);
}

// Relative luminance for contrast checks, with the sRGB conversion outside
// the animation loop. Leave readable foreground colours exactly as supplied.
const linear=Float64Array.from({length:256},(_,i)=>{
  const v=i/255;
  return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
});
const luminance=c=>.2126*linear[c>>16]+.7152*linear[(c>>8)&255]+.0722*linear[c&255];
function readable(fg,bg){
  const light=luminance(bg)+.05;
  const ink=luminance(fg)+.05;
  if(ink>=light*4.5 || light>=ink*4.5)return fg;
  const darkText=light>.23;
  const limit=darkText?light/4.5:light*4.5;
  for(let step=1;step<10;step++){
    const colour=mix(fg,darkText?0:0xffffff,step/10);
    const value=luminance(colour)+.05;
    if(darkText?value<=limit:value>=limit)return colour;
  }
  return darkText?0:0xffffff;
}

// Only remap standard ANSI text colours. Keep truecolour and extended
// palette syntax highlighting supplied by Codex.
function themedInk(cell,ui,fg){
  if(cell.isFgDefault())return cell.isDim()?ui.muted:ui.foreground;
  if(cell.isFgPalette())switch(cell.getFgColor()){
    case 1:case 9:return ui.removed;
    case 2:case 10:return ui.added;
    case 4:case 6:case 12:case 14:return ui.accent;
    case 7:case 15:return cell.isDim()?ui.muted:ui.foreground;
    case 8:return ui.muted;
  }
  return fg;
}
function cellInfo(cell,ui){
  const ch=cell.isInvisible()?' ':cell.getChars()||' ';
  let fg=cell.isFgDefault()?text:cell.isFgPalette()?palette[cell.getFgColor()]:cell.getFgColor();
  let bg=cell.isBgDefault()?-1:cell.isBgPalette()?palette[cell.getBgColor()]:cell.getBgColor();
  const concealed=fg===bg;
  if(ui && !cell.isInverse() && !concealed && (bg===-1||luminance(bg)<.12)){
    fg=themedInk(cell,ui,fg);
    if(cell.isDim() && fg!==ui.muted)fg=mix(fg,bg===-1?ui.background:ui.panel,.32);
  }else{
    if(cell.isInverse()) [fg,bg]=[bg===-1?base:bg,fg];
    if(cell.isDim())fg=mix(fg,bg===-1?base:bg,.32);
  }
  const style=(cell.isBold()?';1':'')+(cell.isItalic()?';3':'')+(cell.isUnderline()?';4':'')+(cell.isStrikethrough()?';9':'');
  return {ch,fg,bg,style,width:cell.getWidth(),inverse:cell.isInverse(),concealed};
}

// A small, fixed conversation for the picker. Keep it separate from the
// terminal buffer so browsing never sends sample output to a running chat.
function previewCells(width, height, ui, scene) {
  const cells = Array(width * height).fill(blank);
  const compact = width < 30;
  const accent = ui?.accent ?? accents[scene];
  const added = ui?.added ?? palette[2];
  const removed = ui?.removed ?? palette[1];
  const fg = ui?.foreground ?? text;
  function line(y, label, ink, bg = -1, marker = ink) {
    const value = ' ' + label + ' ';
    for (let x = 0; x < value.length; x++) {
      cells[y * width + x] = {...blank, ch:value[x], fg:x === 1 ? marker : ink, bg, protected:true};
    }
  }
  if (width < 14 || height < 2) return cells;
  const start = Math.max(0, Math.floor((height - 7) / 2));
  const diff = start + (height >= 7 ? 3 : height >= 4 ? 2 : height - 2);
  if (height >= 4) line(start, compact ? '› Stars' : '› Add more stars', fg, 0x2e323c, accent);
  if (height >= 3) line(diff - 1, compact ? 'sky.js' : 'Edited sky.js', accent);
  line(diff, width < 22 ? '− 12' : '− stars = 12', removed, 0x3c1922);
  line(diff + 1, width < 22 ? '+ 48' : '+ stars = 48', added, 0x113428);
  if (height >= 7) line(diff + 3, compact ? '✓ Passed' : '✓ Tests passed', fg, -1, added);
  return cells;
}

class Display {
  constructor(terminal,options) {
    this.term=terminal;
    this.options=options;
    this.titleMode='Idle';
    this.menu = false;
    this.expanded = false;
    this.focus = 't';
    // Codex reports activity independently of its configurable window title.
    // A permission prompt temporarily takes priority over the running turn.
    this.waiting=new Set();
    terminal.parser.registerOscHandler(7501,data=>{
      const {app,state,id}=Object.fromEntries(data.split(':').map(field=>field.split('=')));
      if(app && app!=='codex')return false;
      if(state==='clear')this.waiting.delete(id);
      else if(app==='codex'){
        if(state==='blocked')this.waiting.add(id);
        else if(state==='idle'){this.reportedMode='Idle';this.waiting.clear();}
        else if(state==='working')this.reportedMode='Working';
        else if(state==='thinking')this.reportedMode='Thinking';
      }
      return true;
    });
    terminal.onTitleChange(title=>{
      this.titleMode=/^(thinking|reasoning|planning)\b/i.test(title)?'Thinking':
        /^([⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏] |(working|running|editing|in progress|streaming|generating|busy)\b)/i.test(title)?'Working':'Idle';
    });
    this.scroll=0;
    this.resize();
  }
  resize() {
    this.w=this.term.cols;
    this.h=this.term.rows;
    this.content=[];
    this.scroll=0;
    this.newScene();
    this.read();
  }
  newScene(){
    this.paint=buildScene(this.w,this.h,this.options.scene,this.options.landscape);
    this.miniature = null;
    this.reset();
  }
  previewFrame({width, height, sample}, time) {
    const {options:o, ui, miniature} = this;
    if (!miniature || miniature.width !== width || miniature.height !== height || miniature.ui !== ui || miniature.sample !== sample) {
      this.miniature = {
        width, height, ui, sample,
        paint:buildScene(width, height, o.scene, o.landscape),
        cells:sample ? previewCells(width, height, ui, o.scene) : null
      };
    }
    return this.miniature.paint(time);
  }
  reset(){this.previous=[]; this.cursor='';this.bar='';}
  get ui(){return this.options.plain?undefined:this.options.ui;}
  read() {
    if(this.ui!==this.lastUI){
      this.lastUI=this.ui;
      this.reset();
    }
    const buf=this.term.buffer.active;
    this.scroll=Math.min(this.scroll,buf.baseY);
    const cell=buf.getNullCell();
    let mode=this.reportedMode??this.titleMode;
    if(mode==='Working' && this.titleMode==='Thinking')mode='Thinking';
    for(let y=0;y<this.h;y++){
      const row=buf.getLine(buf.baseY-this.scroll+y);
      // Only the live viewport can indicate activity, even in scrollback.
      const line=buf.getLine(buf.baseY+y)?.translateToString(true) || '';
      if(/esc to (interrupt|stop|cancel)/i.test(line)) mode=/thinking|planning|reasoning/i.test(line)?'Thinking':'Working';
      let first=-1,last=-1;
      const start=y*this.w;
      for(let x=0;x<this.w;x++){
        const c=row?.getCell(x,cell);
        const value=(!c || (c.isAttributeDefault() && c.getWidth()===1 && !c.getChars()))?blank:cellInfo(c,this.lastUI);
        this.content[start+x]=value;
        if(value.ch!==' '||value.bg!==-1||value.width===0) {
          if(first<0)first=x;
          last=x;
        }
      }
      // Keep the whole span between words clear of decorative characters.
      if(first>=0) for(let x=Math.max(0,first-1);x<=Math.min(this.w-1,last+1);x++){
        const c=this.content[start+x];
        this.content[start+x]={...c,protected:true};
      }
    }
    this.activity=this.waiting.size?'Waiting':mode;
  }
  status(studio) {
    const {options:o, w, scroll, themePicker:picker} = this;
    const label = o.plain ? 'Plain text' : names[o.scene];
    const rotating = o.cycle && o.cycle !== 'Off';
    const state = scroll ? '↑ ' + scroll + ' lines' : o.preview ? 'Preview' : this.menu ? o.state : this.activity;
    const context = ' ' + label + (o.paused ? '  ‖' : '') + (rotating ? '  ↻ ' + o.cycle : '') + '   ' + state;
    const starter = o.preview && !this.menu && !rotating && !o.paused && !o.plain &&
      !this.expanded && starters.includes(o.scene);
    const current = starter ? '›' + keys[o.scene] + ' ' + label : context;

    // Reserve space for complete hints and errors before fitting theme names.
    function bar(hint, left = current, name = o.theme) {
      const right = hint ? hint + ' ' : '';
      const room = w - right.length - 1;
      if (room < 1) return shortName(hint, w).padEnd(w);
      if (name && room >= 10) {
        let prefix = left ? left + '   /   ' : ' ';
        if (prefix.length + Math.min(12, name.length) > room) {
          prefix = state.length + 12 <= room ? ' ' + state + ' / ' : ' ';
        }
        left = prefix + shortName(name, room - prefix.length);
      }
      if (left.length > room) left = '';
      return left.padEnd(w - right.length) + right;
    }

    if (picker?.error) return bar(picker.error, '', picker.names[picker.index]);
    // Profile warnings concern live settings. Studio and Themes have
    // their own errors and controls for recovering or loading a new theme.
    if (studio && (!this.notice || this.studio?.error || this.studio?.hexError)) {
      return studio.bar.padEnd(w).slice(0,w);
    }
    if (!picker && !this.studio) {
      if (this.saveError) {
        if (this.menu && w >= 38) return bar('Settings not saved · This session only');
        return bar(w >= 38 ? 'Settings not saved   ^G controls' : 'Settings not saved');
      }
      if (this.themeError) return bar(w >= 30 ? 'Invalid theme, using defaults' : 'Invalid theme');
    }
    if (this.notice) return bar(this.notice);
    if (picker) {
      const hint = this.studio ? 'Load into your draft' : o.preview ? 'Try for this preview only' :
        'Theme for all · Adjustments for ' + o.state;
      return bar(w >= 60 ? hint : '', context, picker.names[picker.index]);
    }
    if (this.menu) {
      if (this.hovering) {
        const adjust = '−+ ' + o.brightness + '%  [] ' + speed(o) + (o.paused ? '  P resume' : '  P pause');
        if (w < 30) return bar('−+' + o.brightness + '% []' + speed(o) + (o.paused ? ' P ‖' : ' P ▶'), '', '');
        return bar((w >= 38 ? 'Preview  ' : '') + adjust);
      }
      const hint = ({
        t:'Compare themes and edit colours',
        x:'Generate a landscape and matching colours',
        a:'Change animation speed with Codex activity',
        '0':'Hide artwork and theme colours',
        '\t':'Choose which activity to customise',
        d:'Clear saved settings for ' + o.state,
        z:'Restore settings for ' + o.state
      })[this.focus] || '';
      return bar(context.length + hint.length + 2 <= w ? hint : '');
    }
    if (scroll) return bar(w >= 27 ? 'PgUp / PgDn   Esc return' : 'Esc return');
    if (!o.preview) return bar('^G controls');
    const toggle = this.expanded ? 'L starters' : 'L all';
    const help = 'T Themes C sample Ctrl-G controls Q quit';
    const full = 'X generate ' + toggle + ' ' + help;
    if (starter) {
      const strip = starters.map(i => (i === o.scene ? '›' : ' ') + keys[i] + ' ' + names[i]).join(' ');
      for (const hint of [full, 'X L T Themes C sample Ctrl-G controls Q']) {
        if (strip.length + hint.length + 2 <= w) return bar(hint, strip, '');
      }
    }
    for (const hint of [full, help, 'T Themes  C sample  ^G controls  Q']) {
      if (current.length + hint.length + 2 <= w) return bar(hint, current, '');
    }
    if (w >= help.length) return bar(help, '', '');
    if (w < 22) return bar('T C ^G Q', '', '');
    return bar(w >= 31 ? 'T Themes C sample ^G controls Q' : 'T Themes C sample ^G Q', '', '');
  }
  render(time) {
    const {w,h,options:o,ui}=this;
    // Recolour existing output even when a theme change or plain-mode
    // toggle happens while the child process is idle.
    if(ui!==this.lastUI)this.read();
    const scene = this.paint(time);
    const buf=this.term.buffer.active;
    const cursorAt=buf.cursorY*w+Math.min(w-1,buf.cursorX);
    let out='',next=-1,fg=-1,bg=-1,style='';
    const brightness=o.plain?0:o.brightness/100;
    const emit=(i,ch,f,b,s,width=1)=>{
      const old=this.previous[i];
      if(old && old.ch===ch && old.f===f && old.b===b && old.s===s) return;
      this.previous[i]={ch,f,b,s};
      if(i!==next || i%w===0)out+=move(i%w,Math.floor(i/w));
      if(style!==s) {style=s;out+=CSI+'0'+s+'m';bg=fg=-1;}
      if(fg!==f && (ch!==' ' || s)){out+=foreground(f);fg=f;}
      if(bg!==b){out+=background(b);bg=b;}
      out+=ch;
      next=i+width;
    };
    const studio=this.menu ? null : this.studio?.footer();
    const {width:boxW=0, rows:controls, preview} = this.menu ? panel(this) : {};
    const miniature = preview && this.previewFrame(preview, time);
    // Leave the chat and diff markers visible to the left of the controls.
    const boxX = w - boxW >= 20 ? w - boxW - 2 : Math.floor((w - boxW) / 2);
    const boxY=controls?Math.max(0,Math.floor((h-controls.length)/2)):0;
    const surface=ui?.panel??0x181c2b;
    const accent=readable(ui?.accent??accents[o.scene],surface);
    const menuText=ui?readable(ui.foreground,ui.panel):text;
    const highlightBg = this.menu && mix(surface, accent, .18);
    for(let y=0;y<h;y++) {
      const overlay=controls?.[y-boxY];
      const rowBg=overlay?.selected ? highlightBg : surface;
      const rowFg=overlay?.selected ? readable(accent,rowBg) : overlay?.heading ? accent : menuText;
      const row=studio && y-h+studio.lines.length;
      for(let x=0;x<w;x++) {
        const i=y*w+x;
        if(studio && row>=0){
          const swatch=row===1 && x>0 && x%3!==0 && x<=studio.colours.length*3;
          const colour=swatch?studio.colours[Math.floor((x-1)/3)]:row===0?accent:menuText;
          emit(i,swatch?'█':studio.lines[row][x]||' ',colour,ui.panel,'');
          continue;
        }
        // Both the full screen and the inset use the same animation clock,
        // colour blending and contrast checks. Only their source cells differ.
        let j=i, frame=scene, c=this.content[i];
        if(overlay!==undefined && x>=boxX && x<boxX+boxW){
          const dx=x-boxX;
          const dy=y-boxY;
          if (!preview || dx < preview.x || dx >= preview.x + preview.width ||
              dy < preview.y || dy >= preview.y + preview.height) {
            emit(i,overlay.text[dx]||' ',overlay.swatches?.get(dx)??rowFg,rowBg,overlay.selected?';1':'');
            continue;
          }
          j = (dy - preview.y) * preview.width + dx - preview.x;
          frame = miniature;
          c = this.miniature.cells?.[j] ?? blank;
        }
        if(!c.width){ this.previous[i]=null;continue; }
        const {color,ink,glyph,pixels,black=pixels}=frame;
        const locked=c.protected||(frame===scene && i===cursorAt);
        const k=brightness*(locked?.45:1);
        const backdrop=ui?mix(ui.background,color[j],k):black?tint(color[j],k):mix(base,color[j],k)&0xfefefe;
        const deco=!locked && !o.plain && brightness && glyph[j] && ink[j]!==0;
        // A dim star on a bright nebula should blend into the gas, never cut
        // a dark hole through it.
        const highlight=deco && !black && o.scene>=6 ? (
          (Math.max(ink[j]>>16,color[j]>>16)<<16) |
          (Math.max((ink[j]>>8)&255,(color[j]>>8)&255)<<8) |
          Math.max(ink[j]&255,color[j]&255)) : ink[j];
        const ch=deco?glyph[j]:c.ch;
        let f=deco?(ui?mix(ui.background,highlight,brightness):tint(highlight,brightness)):c.fg;
        let b=c.bg===-1?backdrop:c.bg;
        if(locked && (brightness||ui) && !c.inverse){
          // Leave solid highlights and reversed selections intact. Plain
          // text mode also bypasses compositing and foreground adjustments.
          if(c.bg===-1){
            const light=luminance(b);
            if(brightness && light>.06)b=tint(b,Math.sqrt(.06/light));
          }else if(luminance(c.bg)<.12)b=panelColour(c.bg,backdrop,ui,brightness);
          if(ch!==' ')f=c.concealed?b:readable(f,b);
        }
        emit(i,ch,f,b,c.style,c.width);
      }
    }
    const bar = this.status(studio);
    if(this.bar!==bar) {
      this.bar=bar;
      out+=move(0,h)+CSI+'0m'+foreground(accent)+background(ui?.panel??((scene.black??scene.pixels)?0:0x101524))+bar;
    }
    const cursor=move(Math.min(buf.cursorX,w-1),buf.cursorY)+
      (this.term.modes.showCursor && !this.menu && !o.preview && !this.scroll?CSI+'?25h':CSI+'?25l');
    if(!out && cursor===this.cursor)return '';
    this.cursor=cursor;
    return CSI+'?25l'+CSI+'0m'+out+CSI+'0m'+cursor;
  }
}
module.exports={Display};
