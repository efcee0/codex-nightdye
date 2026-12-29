#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {stdin,stdout}=process;
function fail(msg){console.error('Nightdye: '+msg);process.exit(1);}
let launch, startSession;
try{launch=require('./cli.cjs').parse(process.argv.slice(2));}
catch(e){fail(e.message);}
if(!launch)return;
const {args,studioName,themeError}=launch;
let {defaults,overrides}=launch;
const live = !defaults.preview;
if(!stdin.isTTY||!stdout.isTTY)fail('Open Nightdye in an interactive terminal.');
function hasCodex(){
  return (process.env.PATH || '').split(path.delimiter).some(dir=>{
    try{
      const file=path.join(dir,'codex');
      fs.accessSync(file,fs.constants.X_OK);
      return fs.statSync(file).isFile();
    }catch{return false;}
  });
}
// Present the POSIX relay and Windows ConPTY through the same PTY interface.
function prepareUnix(){
  if(!hasCodex())throw Error('Could not find codex on PATH.');
  const helper=require('./setup.cjs').ensurePty();
  return (args,{env})=>{
    const proc=spawn(helper,['codex',...args],{stdio:['pipe','pipe','inherit',1],env});
    proc.on('error',e=>finish(1,e.message));
    proc.stdin.on('error',e=>{if(e.code!=='EPIPE')finish(1,e.message);});
    return {
      write(data){if(proc.stdin.writable)proc.stdin.write(data);},
      pause:()=>proc.stdout.pause(),
      resume:()=>proc.stdout.resume(),
      resize:()=>proc.kill('SIGWINCH'),
      kill:()=>proc.kill('SIGHUP'),
      onData:fn=>proc.stdout.on('data',fn),
      onExit:fn=>proc.on('close',(code,signal)=>fn({exitCode:code??(signal?1:0)}))
    };
  };
}
if(live){
  try{startSession=process.platform==='win32'?require('./windows.cjs').prepare():prepareUnix();}
  catch(e){fail(e.message);}
}
const {Terminal}=require('./vendor/xterm-headless.js');
const {Unicode11Addon}=require('./vendor/addon-unicode11.js');
const {Display}=require('./display.cjs');
const {actions,shortName}=require('./controls.cjs');
const {keys,space,starters,gallery}=require('./art.cjs');
const {Preferences,states,draftName,generate,renderOptions,builtins,names:themeNames,load,select}=require('./themes.cjs');
const {Studio,colourSample}=require('./studio.cjs');
let preferences = live ? new Preferences(defaults.theme) : null;
function profile(state,saved,base=defaults,flags=overrides){
  const options={...base,...saved,...flags,state,elapsed:0,time:13,energy:1};
  if(flags.cycle==='Space' && flags.scene===undefined && !space.includes(options.scene)){
    options.scene=launch.baseDefaults.scene;
  }
  return options;
}
function loadProfiles() {
  return Object.fromEntries(states.map(state => [state, profile(state, preferences?.get(state))]));
}
let profiles = loadProfiles();
let o=profiles.Idle;
const term=new Terminal({cols:Math.max(1,stdout.columns),rows:Math.max(1,stdout.rows-1),
  allowProposedApi:true,scrollback:10000,logLevel:'off'});
term.loadAddon(new Unicode11Addon());
term.unicode.activeVersion='11';
const screen=new Display(term,o);
let studio=studioName?new Studio(studioName,screen,live,launch.generating):null;
let undoDraft, undoSettings, noticeTimer;
const sceneChanges=new Map();
screen.studio=studio;
screen.saveError=preferences?.error;
screen.themeError=themeError;
const CSI='\x1b[';
let child=null,last=performance.now(),dirty=true,queued=false;
let stopped=false,blocked=false,focused=true,mode='',pasting=false,tail=Buffer.alloc(0);
let pending=0,exitStatus;
const wasRaw=stdin.isRaw;
const safeModes=CSI+'?1000l'+CSI+'?1002l'+CSI+'?1003l'+CSI+'?1006l';
const restore=CSI+'0m'+safeModes+CSI+'?1004l'+CSI+'?2004l'+CSI+'?1l'+CSI+'?7h'+CSI+'?25h'+CSI+'?1049l';
function clean(){
  if(stopped)return;
  stopped=true;
  if(child && exitStatus===undefined)try{child.kill();}catch{}
  if(stdin.isTTY)stdin.setRawMode(!!wasRaw);
  try{fs.writeSync(1,restore);}catch{}
}
function finish(code=0,msg=''){
  clean();
  if(msg)console.error(msg);
  process.exit(code);
}
process.on('exit',clean);
for(const sig of ['SIGINT','SIGTERM','SIGHUP','SIGQUIT'])process.on(sig,()=>finish(0));
process.on('uncaughtException',e=>finish(1,e.stack));
stdin.setRawMode(true);
stdin.resume();
stdout.write(CSI+'?1049h'+CSI+'?7l'+CSI+'?25l'+CSI+'?2004h'+CSI+'?1004h'+CSI+'2J');
stdout.on('drain',()=>{blocked=false;draw();});
function send(b){if(exitStatus===undefined)child?.write(b);}
term.onData(send);
for(const [id,color] of [[10,'eaea/eeee/f8f8'],[11,'0707/0b0b/1717'],[12,'eaea/eeee/f8f8']]){
  term.parser.registerOscHandler(id,data=>{
    if(data==='?'){
      const ui=screen.ui;
      const value=ui && (id===11?ui.background:ui.foreground);
      const response=ui?value.toString(16).padStart(6,'0').match(/../g).map(c=>c+c).join('/'):color;
      send('\x1b]'+id+';rgb:'+response+'\x1b\\');
    }
    return true;
  });
}
function selectState(state){
  const previous=o;
  o=screen.options=profiles[state];
  if(previous.scene!==o.scene)screen.newScene();
  else if(!o.paused && !previous.paused){
    // Keep the animation continuous when two states use the same artwork.
    o.time=previous.time;
    o.energy=previous.energy;
  }
}
function draw(){
  if(stopped||blocked||term.modes.synchronizedOutputMode && pending)return;
  if(dirty){screen.read();dirty=false;}
  // Keep the picker on its selected state even if Codex changes activity.
  if(!screen.menu && !o.preview && screen.activity!==o.state)selectState(screen.activity);
  const mouse=term.modes.mouseTrackingMode;
  const modes=(term.modes.applicationCursorKeysMode?'1':'0')+mouse;
  let prefix='';
  if(mode!==modes){
    mode=modes;
    prefix=CSI+(term.modes.applicationCursorKeysMode?'?1h':'?1l')+safeModes;
    if(mouse!=='none')prefix+=CSI+'?1006h'+CSI+(mouse==='any'?'?1003h':mouse==='drag'?'?1002h':'?1000h');
  }
  const data=prefix+screen.render(screen.options.time);
  if(data)blocked=!stdout.write(data);
}
function redraw(){
  if(queued)return;
  queued=true;
  setTimeout(()=>{queued=false;draw();},13);
}
function notice(message){
  clearTimeout(noticeTimer);
  screen.notice=message;
  if(message)noticeTimer=setTimeout(()=>{screen.notice='';draw();},3200);
}
function clearReset(){
  undoSettings=screen.undoReset=null;
  if(screen.focus==='z')screen.focus='d';
}
function change(patch){
  Object.assign(o,patch);
  if(!studio && preferences){
    if(screen.undoReset===o.state)clearReset();
    preferences.save(o.state,patch);
  }
  screen.saveError=preferences?.error;
}
function resetActivity(undo){
  const state=o.state;
  if(undo && screen.undoReset!==state)return;
  const previous=preferences.save(state,undo?undoSettings:null);
  screen.saveError=preferences.error;
  if(screen.saveError)return;
  if(undo){
    clearReset();
    notice(state+' settings restored');
  }else if(previous){
    undoSettings=previous;
    screen.undoReset=state;
    screen.focus='z';
    notice(state+' reset · Z undo');
  }else{
    notice(state+' already uses defaults');
  }
  profiles[state]=profile(state,preferences.get(state));
  selectState(state);
}
function showSample(){
  if(live)return;
  term.write(CSI+'2J'+CSI+'H'+(o.sample?colourSample(term.rows,studio?Math.min(54,term.cols):undefined,term.cols):''),()=>{
    dirty=true;
    draw();
  });
}
// Keep the current activity profiles intact while trying a new design.
// Preview owns the keyboard, but a running Codex keeps its real screen buffer.
function openDraft(generating) {
  const name = studio?.name ?? draftName();
  undoDraft = studio;
  // Copy nested colours and terrain so cancelling cannot alter a live profile.
  const design = generating ? renderOptions(generate(name)) : structuredClone(o);
  o = screen.options = {...o, ...design, preview:true, plain:false, cycle:'Off'};
  studio = screen.studio = new Studio(name, screen, live, generating);
  studio.undoAvailable = !!undoDraft;
  screen.themePicker = null;
  screen.menu = false;
  screen.newScene();
  if (o.sample) showSample();
}
function restoreDraft() {
  studio = screen.studio = undoDraft;
  undoDraft = null;
  studio.undoAvailable = false;
  o = screen.options = studio.options;
  screen.newScene();
  if (o.sample) showSample();
  notice('Previous draft restored');
  draw();
}
function closeOverlay() {
  undoDraft = studio = screen.studio = null;
  screen.themePicker = null;
  screen.menu = false;
  o = screen.options = profiles[live ? screen.activity : 'Idle'];
  screen.newScene();
  if (live) draw();
  else showSample();
}
function applyTheme(theme) {
  const picker = screen.themePicker;
  const changes = picker?.changes.get(picker.index);
  const name = theme?.name || 'default';
  const scope = changes ? ' for all · '+o.state+' adjusted' : ' for all activities';
  const message = picker ? shortName(name,screen.w-scope.length) + scope :
    'Saved and selected ' + shortName(name,screen.w-19);
  // Explicitly choosing a theme supersedes one-off launch flags.
  defaults = {...launch.baseDefaults, ...renderOptions(theme)};
  overrides = {};
  preferences = new Preferences(defaults.theme);
  if (changes) preferences.save(o.state, changes);
  profiles = loadProfiles();
  clearReset();
  // Preserve exactly what was previewed for this activity, even when it
  // included a temporary launch override or the profile could not be saved.
  if (picker) profiles[o.state] = o;
  screen.saveError = preferences.error;
  screen.themeError = false;
  if (!screen.saveError) notice(message);
  closeOverlay();
}
function saveDraft() {
  try {
    const {theme, message} = studio.save();
    if (!live) return finish(0, message);
    applyTheme(theme);
  } catch {
    // Studio keeps the draft, or a retry for an already-written file.
    draw();
  }
}
function openThemes() {
  let list, warning;
  try { list = themeNames(); }
  catch { list = builtins; warning = 'Saved themes unavailable'; }
  const names = ['default', ...list];
  const active = o.theme ?? 'default';
  if (!names.includes(active)) names.push(active); // Removed since this chat started.
  const width = names.reduce((w, name) => Math.max(w, name.length + 15), 40);
  screen.themePicker = {names, active, width, original:o, backToMenu:screen.menu, index:names.indexOf(active), changes:new Map(),
    builtinCount:builtins.length + 1, warning};
  screen.menu = true;
  o = screen.options = {...o};
  screen.reset();
}
function tryTheme(name, picker) {
  const {original} = picker;
  // The active row can include unsaved edits or a one-off launch override.
  if (name === picker.active) return {...original};
  const base = {...launch.baseDefaults, ...renderOptions(load(name)),
    preview:original.preview, sample:original.sample};
  const saved = live && !studio ? new Preferences(base.theme).get(original.state) : null;
  return profile(original.state, saved, base, {});
}
function adjustment(k, target = o) {
  if (k === 'p' || k === ' ') return {paused:!target.paused};
  if (['-', '_', '+', '='].includes(k)) {
    return {brightness:Math.min(100, Math.max(0, target.brightness + ('+='.includes(k) ? 5 : -5)))};
  }
  if (k === '[' || k === ']') {
    return {speed:Math.min(25, Math.max(2, Math.round(target.speed * 10) + (k === '[' ? -1 : 1))) / 10};
  }
}
function themeInput(key) {
  const picker = screen.themePicker;
  const {names, index} = picker;
  const patch = adjustment(key.toLowerCase());
  if (patch && !picker.error) {
    // Keep separate, temporary adjustments while comparing themes. Only
    // Enter on the chosen row can publish its values to the live profile.
    picker.changes.set(index, {...picker.changes.get(index), ...patch});
    Object.assign(o, patch);
  } else if (/^\x1b(?:\[|O)[A-D]$/.test(key)) {
    const step = 'BC'.includes(key[2]) ? 1 : -1;
    picker.index = (index + step + names.length) % names.length;
    // Try one activity without changing its real profile or the active file.
    try {
      o = screen.options = {...tryTheme(names[picker.index], picker), ...picker.changes.get(picker.index)};
      picker.error = null;
    } catch {
      o = screen.options = picker.original;
      picker.error = 'Theme unavailable';
    }
    screen.newScene();
  } else if (key.toLowerCase() === 'e' || key === '\r' && studio) {
    if (!picker.error) openDraft(false);
  } else if (key === '\r' && !live) {
    // Preview never selects a theme on disk. Studio saves are explicit.
    if (picker.error) return;
    profiles.Idle = o;
    screen.themeError = false;
    return closeOverlay();
  } else if (key === '\r') {
    if (picker.error) return;
    let theme;
    try { theme = select(names[index]); }
    catch { picker.error ||= 'Cannot save theme'; return draw(); }
    return applyTheme(theme);
  } else if (['\x1b','q','Q','\x03','\x07'].includes(key)) {
    screen.themePicker = null;
    screen.menu = key === '\x1b' && picker.backToMenu;
    o = screen.options = picker.original;
    screen.newScene();
  }
  draw();
}
function choose(i,automatic=false){
  if(automatic)o.scene=i;
  else{
    o.cycle='Off';
    change({scene:i,plain:false,...sceneChanges.get(i)});
    sceneChanges.clear();
    if(studio || o.state===screen.activity)screen.menu=false;
    else {
      screen.expanded=false;
      screen.focus='\t';
    }
  }
  o.elapsed=0;
  screen.newScene();
}
function step(direction,automatic=false){
  const order = o.cycle === 'Space' ? space :
    o.cycle === 'All' || screen.expanded ? gallery : starters;
  const index = order.indexOf(o.scene);
  // A saved scene can sit outside the current list. Enter at the nearest end.
  const start = index < 0 && direction < 0 ? 0 : index;
  choose(order[(start + direction + order.length) % order.length], automatic);
}
// Existing letter shortcuts for the promoted scenes still work.
const shortcuts = {m:'1', e:'2', g:'3', '7':'4'};
const sceneFor = k => k.length === 1 ? keys.indexOf(shortcuts[k] ?? k) : -1;
function focusControl(key) {
  screen.focus = key;
  // Only the renderer sees the highlighted background. The profile and
  // draft stay intact until Enter or a direct scene shortcut selects it.
  const scene = keys.indexOf(key);
  const wasPreviewing = screen.hovering;
  screen.hovering = scene >= 0;
  screen.options = screen.hovering ? {...o, scene, plain:false, cycle:'Off', ...sceneChanges.get(scene)} : o;
  if (screen.hovering || wasPreviewing) screen.newScene();
}
function moveFocus(direction) {
  const items = actions(screen);
  const index = items.findIndex(item => item.key === screen.focus);
  focusControl(items[(index + direction + items.length) % items.length].key);
  draw();
}
function command(key){
  if(screen.notice)notice('');
  if(studio?.pendingActivation){
    if(key==='\r')return saveDraft();
    if(['q','Q','\x1b','\x03','\x04'].includes(key)){
      const message='Saved '+studio.name+'. Activate with nightdye use '+studio.name;
      if(studioName)return finish(0,message);
      notice(message);
      return closeOverlay();
    }
    return;
  }
  if(screen.themePicker)return themeInput(key);
  // Holding Ctrl for the second key sends Ctrl-T or Ctrl-X. Interpret these
  // only in our controls, leaving ordinary Codex input untouched.
  let k=screen.menu && key==='\x14' ? 't' : screen.menu && key==='\x18' ? 'x' : key.toLowerCase();
  if (screen.menu) {
    if (/^\x1b(?:\[|O)[AB]$/.test(key)) return moveFocus(key.endsWith('B') ? 1 : -1);
    if (/^\x1b(?:\[|O)[CD]$/.test(key)) {
      const right = key.endsWith('C');
      if (screen.focus === '+') k = right ? '+' : '-';
      else if (screen.focus === ']') k = right ? ']' : '[';
      else return moveFocus(right ? 1 : -1);
    }
    if (k === '\r') k = screen.focus;
    if (k === '\x1b' && screen.expanded) k = 'l';
    const target = ({'-':'+', '_':'+', '=':'+', '[':']', ' ':'p'})[k] || k;
    // Global control shortcuts also work from the gallery. Ignore unbound
    // keys before changing focus or throwing away a staged adjustment.
    const control = actions({options:o, studio, undoReset:screen.undoReset}).find(item => item.key === target);
    const scene = sceneFor(k);
    if (!control && scene < 0 && !['q','\x1b','\x03','\x07'].includes(k)) return;
    if (screen.hovering) {
      const patch = adjustment(k, screen.options);
      if (patch) {
        const {scene} = screen.options;
        sceneChanges.set(scene, {...sceneChanges.get(scene), ...patch});
        Object.assign(screen.options, patch);
        return draw();
      }
      focusControl('t');
    }
    if (scene < 0) sceneChanges.clear();
    if (control && scene < 0) {
      if (!['t','x','l'].includes(target)) screen.expanded = false;
      screen.focus = target;
    }
  }
  if(k==='t' && (screen.menu || (o.preview && studio?.hex==null))){
    openThemes();
    return draw();
  }
  if(studio){
    if(k==='z' && undoDraft && !screen.menu && studio.hex===null)return restoreDraft();
    if(k==='x')screen.menu=false;
    if(!screen.menu && studio.input(k)){draw();return;}
    if(['0','a'].includes(k))return;
    if(!screen.menu && k==='\r')return saveDraft();
    if(!studioName && (k==='q' || (!screen.menu && ['\x03','\x04','\x1b'].includes(k)))){
      return closeOverlay();
    }
  }
  const scene = sceneFor(k);
  const patch = adjustment(k);
  if(k==='x' && !studio)openDraft(true);
  else if(scene >= 0)choose(scene);
  else if(k==='l'){
    screen.expanded = !screen.expanded;
    screen.menu = true;
    focusControl(screen.expanded ? keys[o.scene] : 'l');
  }
  else if(!screen.menu && [CSI+'C',CSI+'D','\x1bOC','\x1bOD'].includes(key))step(key.endsWith('C')?1:-1);
  else if(k==='\t' && screen.menu && !o.preview)selectState(states[(states.indexOf(o.state)+1)%states.length]);
  else if(k==='c' && !live){o.sample=!o.sample;screen.menu=false;showSample();}
  else if((k==='d' || k==='z') && screen.menu && !o.preview)resetActivity(k==='z');
  else if(patch)change(patch);
  else if(k==='0')change({plain:!o.plain});
  else if(k==='a' && !o.preview && ['Working','Thinking'].includes(o.state))change({reactive:!o.reactive});
  else if(k==='\x07'){
    if(screen.menu&&!o.preview)send(k);
    screen.menu=!screen.menu;
    screen.expanded=false;
    screen.focus='t';
  }
  else if(o.preview && (k==='q' || (!screen.menu && ['\x03','\x04','\x1b'].includes(k))))finish();
  else if(['q','\x1b','\r','\x03'].includes(k))screen.menu=false;
  draw();
}
function returnToLive(){
  if(!screen.scroll)return;
  screen.scroll=0;
  dirty=true;
  draw();
}
function keypress(b){
  // A read may contain multiple page keys followed by the start of a prompt.
  if(!o.preview && !screen.menu && term.buffer.active.type==='normal'){
    const page=Math.max(1,term.rows-2);
    while(b.length>=4){
      const first=b.subarray(0,4).toString();
      if(first!==CSI+'5~' && first!==CSI+'6~')break;
      screen.scroll=first===CSI+'5~'?Math.min(term.buffer.active.baseY,screen.scroll+page):
        Math.max(0,screen.scroll-page);
      dirty=true;
      b=b.subarray(4);
    }
    if(!b.length)return draw();
  }
  const key=b.toString('utf8');
  if(key===CSI+'I'||key===CSI+'O'){
    focused=key===CSI+'I';
    if(term.modes.sendFocusMode)send(b);
    if(focused){screen.reset();draw();}
    return;
  }
  if(screen.scroll && !screen.menu && !o.preview){
    returnToLive();
    if(key==='\x1b')return;
  }
  if(screen.menu||o.preview||b[0]===7){
    // A single read can include letters, cursor keys (CSI or SS3) and Enter.
    for(const token of key.matchAll(/\x1b(?:\[[0-?]*[ -/]*[@-~]|O.)|./gsu)){
      // Once the picker closes, pass the remaining bytes through untouched.
      if(!screen.menu && !o.preview && token[0]!=='\x07'){
        return send(b.subarray(Buffer.byteLength(key.slice(0,token.index))));
      }
      command(token[0]);
    }
    return;
  }
  send(b);
}
// Forward pasted chat bytes unchanged. Only a colour field needs the entire
// value, and it must not interpret pasted text as keyboard shortcuts.
const pasteStart=Buffer.from(CSI+'200~'), pasteEnd=Buffer.from(CSI+'201~');
let pasteValue='', bracketed=false, tailTimer;
function input(chunk){
  clearTimeout(tailTimer);
  let data=tail.length?Buffer.concat([tail,chunk]):chunk;
  tail=Buffer.alloc(0);
  while(data.length){
    const marker=pasting?pasteEnd:pasteStart;
    const index=data.indexOf(marker);
    let bytes=index<0?data:data.subarray(0,index);
    if(index<0){
      // Markers can straddle reads. A standalone Esc must still work.
      for(let j=Math.min(marker.length-1,data.length);j>0;j--){
        if(data.subarray(-j).equals(marker.subarray(0,j))){
          tail=data.subarray(-j);
          bytes=data.subarray(0,-j);
          if(!pasting)tailTimer=setTimeout(()=>{
            const pending=tail;
            tail=Buffer.alloc(0);
            keypress(pending);
          },30);
          break;
        }
      }
    }
    if(bytes.length){
      if(!pasting)keypress(bytes);
      else if(!o.preview && !screen.menu)send(bytes);
      else if(studio && studio.hex!==null){
        pasteValue=pasteValue.length+bytes.length>128?'!':pasteValue+bytes.toString();
      }
    }
    if(index<0)break;
    if(!pasting){
      returnToLive();
      bracketed=!o.preview && !screen.menu && term.modes.bracketedPasteMode;
      pasteValue='';
    }else if(studio && studio.hex!==null && !screen.menu){
      studio.pasteHex(pasteValue);
      draw();
    }
    if(bracketed)send(marker);
    pasting=!pasting;
    data=data.subarray(index+marker.length);
  }
}
stdin.on('data',input);
stdin.on('end',()=>finish());
stdout.on('resize',()=>{
  term.resize(Math.max(1,stdout.columns),Math.max(1,stdout.rows-1));
  screen.resize();
  if(o.preview && o.sample)showSample();
  if(exitStatus===undefined)child?.resize(term.cols,term.rows);
  draw();
});
if(live){
  try{
    child=startSession(args,{
      cols:term.cols,rows:term.rows,cwd:process.cwd(),
      env:{...process.env,TERM:'xterm-256color',COLORTERM:'truecolor',TERM_PROGRAM:'Nightdye'}
    });
  }catch(e){finish(1,'Could not start Codex: '+e.message);}
  child.onData(buf=>{
    pending++;
    if(pending>20)child.pause();
    term.write(buf,()=>{
      if(--pending<5 && exitStatus===undefined)child.resume();
      dirty=true;
      redraw();
      if(pending===0 && exitStatus!==undefined)done();
    });
  });
  function done(){
    const buf=term.buffer.active,lines=[];
    for(let i=0;i<term.rows;i++)lines.push(buf.getLine(buf.baseY+i)?.translateToString(true)||'');
    const msg=lines.filter(l=>l.trim()).slice(-6);
    const resume=msg.find(l=>/codex resume [\w-]+/.test(l));
    finish(exitStatus,exitStatus?msg.join('\n')||'Codex exited with status '+exitStatus+'.':resume||'');
  }
  child.onExit(({exitCode})=>{exitStatus=exitCode??1;if(!pending)done();});
}
if(o.sample)showSample();
else draw();
setInterval(()=>{
  const now=performance.now(),dt=Math.min(.3,(now-last)/1000);last=now;
  const current=screen.options;
  if(!focused||current.paused||current.plain||screen.scroll||blocked)return;
  const target=!current.reactive?1:current.state==='Thinking'?1.25+.2*Math.sin(current.time*3):current.state==='Working'?1.6:1;
  current.energy+=(target-current.energy)*Math.min(1,dt*2);
  current.time+=dt*current.speed*current.energy;
  if(o.cycle!=='Off'&&!screen.menu&&(o.elapsed+=dt)>=60)step(1,true);
  draw();
},100);
