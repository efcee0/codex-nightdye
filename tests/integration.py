"""Smoke-test the actual interactive launcher with an isolated Codex home."""
import sys, os, pathlib, pty, json, time, select, subprocess, termios, fcntl, struct, tempfile, signal, re
root=pathlib.Path(__file__).resolve().parents[1]
def check(args, env, fixture=False):
    m,s=pty.openpty()
    def resize(w,h):
        fcntl.ioctl(s,termios.TIOCSWINSZ,struct.pack('HHHH',h,w,0,0))
    resize(102,31)
    normal=termios.tcgetattr(s)
    p=subprocess.Popen([str(root/'nightdye')]+args,stdin=s,stdout=s,stderr=s,env=env,cwd=env['CODEX_HOME'])
    out=bytearray()
    def readable():
        return re.sub(rb'\x1b\[[0-9;?<]*[a-zA-Z]',b'',out).decode('utf8','replace')
    def expect(token,timeout=5):
        out.clear()
        until=time.time()+timeout
        while time.time()<until:
            if select.select([m],[],[],.06)[0]:
                out.extend(os.read(m,65536))
                if token.encode() in out or token in readable():return
            elif p.poll() is not None:break
        raise AssertionError((token,readable()[-600:]))
    def drain(duration,wait=False):
        until=time.time()+duration
        while time.time()<until:
            if select.select([m],[],[],.02)[0]: os.read(m,65536)
            elif p.poll() is not None: break
        if wait: return p.wait(timeout=1)
    def press(keys,token):
        os.write(m,keys)
        expect(token)
    def repaint(token):
        drain(.08)
        press(b'\x1b[I',token)
    try:
        if args[:1]==['generate']:
            expect('GENERATOR')
            if fixture=='discard':
                press(b'\x07','T  Themes')
                press(b't','THEMES')
                press(b'\x1b[B','default')
                press(b'q','GENERATOR')
                os.write(m,b'q')
            else:
                press(b'\r','Saved and selected mix-')
            assert drain(3,True)==0
        elif args[:1]==['preview']:
            expect('Show stars')
            for launch,cancel in [(b'x',b'q'),(b'\x07x',b'\x1b')]:
                press(launch,'GENERATOR')
                press(cancel,'›2 Ember Pine')
                press(b'\x1b[I','Show stars')  # Focus forces a fresh frame.
            press(b'\x07','T  Themes')
            press(b't','THEMES')
            press(b'\x1b[B','Moonlake')
            press(b'\x1b','Ember Pine')  # Cancel restores the launch override.
            press(b't','THEMES')
            press(b'\x1b[B','Moonlake')
            press(b'\r','›1 Moonlake')  # Preview applies only until exit.
            os.write(m,b'q')
            assert drain(3,True)==0
        elif 'studio' in args:
            expect('Enter save & use')
            if 'discard' in args:
                press(b'\x07','T  Themes')
                press(b't','THEMES')
                press(b'\x1b[A','› ultraviolet')
                press(b'\r','STUDIO')
                press(b'\x07\x18','GENERATOR')
                os.write(m,b'q')
            else:
                press(b't','THEMES')
                press(b'\x1b[B\x1b[B','› solstice')
                press(b'\r','STUDIO')
                os.write(m,b'v')
                expect('Moonlake')
                os.write(m,b'#')
                expect('Editing accent')
                os.write(m,b'aa88ff\r')
                expect('#aa88ff')
                os.write(m,b'\r')
                expect('Saved and selected')
            assert drain(3,True)==0
        elif isinstance(fixture,str):
            if fixture=='scrollback':
                expect('Fixture_ready')
                press(b'history\r','End_of_history')
                press(b'\x1b[5~','Esc return')
                press(b'Hello!\r','Typed_once')
                press(b'\x1b[5~','Esc return')
                press(b'\x1b[200~a\x07b\x1b[201~','^G controls')
                press(b'\r','Pasted_once')
                press(b'\x1b[5~','Esc return')
                press(b'\x1b','^G controls')
                press(b'\x1b[5~Hello!\r','Typed_once')
            elif fixture=='draft recovery':
                config=pathlib.Path(env['XDG_CONFIG_HOME'])/'nightdye'
                active=config/'active-theme'
                expect('Fixture_ready')
                press(b'\x07xe#','Editing accent')
                press(b'\x1b[200~color: #65EBDC;\x1b[201~','Paste one #RRGGBB')
                os.write(m,b'\r')
                repaint('Paste one #RRGGBB')
                for part in [b'\x1b[200~#12',b'34',b'56\x1b[20']:
                    os.write(m,part)
                    drain(.04)
                press(b'1~','#123456')
                press(b'\r','Enter save & use')
                press(b't','THEMES')
                press(b'\x1b[B','Pinwheel Galaxy')
                press(b'\x1b','#123456')  # Direct T returns directly to the draft.
                press(b't\x1b[B\r','STUDIO')
                repaint('Z undo')
                press(b'z','#123456')
                assert not config.exists()
                active.mkdir(parents=True)  # Only activation fails.
                press(b'\r','Enter retry activation')
                [saved]=(config/'themes').glob('mix-*.json')
                assert json.loads(saved.read_text())['ui']['accent']=='#123456'
                first=saved.stat()
                active.rmdir()
                press(b'\r','Saved and selected '+saved.stem)
                assert active.read_text().strip()==saved.stem
                assert saved.stat().st_mtime_ns==first.st_mtime_ns
                assert list(saved.parent.iterdir())==[saved]
            elif fixture=='gallery':
                config=pathlib.Path(env['XDG_CONFIG_HOME'])/'nightdye'
                expect('Fixture_ready')
                resize(40,12)
                os.kill(p.pid,signal.SIGWINCH)
                drain(.2)
                rain=b'\x07l'+b'\x1b[B'*3  # Pinwheel → Orion → Galaxy → Digital rain
                press(rain,'Digital rain')
                press(b'p+]','P resume')
                os.write(m,b'?a')  # The busy-speed shortcut is inactive on Idle.
                repaint('P resume')
                assert all(s in readable() for s in ['Digital rain','63%','0.90×']),readable()
                press(b'\x1b[B','Neon waves')
                press(b'\x1b[A','P resume')
                press(b'\x1b','All 17 backgrounds')
                press(b'\x1b','Pinwheel Galaxy')
                assert not config.exists()
                press(rain+b'p+]\r','Digital rain  ‖')
                choices=json.loads((config/'preferences.json').read_text())
                assert choices=={'Idle':dict(scene='matrix',paused=True,brightness=63,speed=.9,plain=False)},choices
                press(b'\x07\x1b[A\r','Idle reset')
                press(b'\r','Idle settings restored')
                assert json.loads((config/'preferences.json').read_text())==choices
                press(b'\t','Thinking')
                press(b'a','Speed up when busy')
                press(b't\x1b[B+p\r','lagoon for all · Thinking adjusted')
                profile=config/'profiles'/'lagoon.json'
                assert json.loads(profile.read_text())=={'Thinking':{'brightness':90,'paused':True}}
                assert json.loads((config/'preferences.json').read_text())['Thinking']=={'reactive':False}
            elif fixture=='live generator':
                expect('Fixture_ready')
                for cancel in [b'q',b'\x1b']:
                    press(b'\x07x','GENERATOR')
                    press(b'x','GENERATOR')
                    press(b'v','GENERATOR')
                    press(b'e','STUDIO')
                    press(b'c\t+#','Editing foreground')
                    press(b'4488ff\r','#4488ff')
                    press(cancel,'Ember Pine   Idle   /   mix-')
                    press(b'\x1b[I','Fixture_ready')
                press(b'\x07x','GENERATOR')
                press(b'e','STUDIO')
                press(b'#','Editing accent')
                press(b'aa88ff\r','#aa88ff')
                press(b'\r','Moonlake   Idle   /   mix-')
                press(b'work\r','Moonlake   Working   /   mix-')
            elif fixture=='live editor':
                active=pathlib.Path(env['XDG_CONFIG_HOME'])/'nightdye'/'active-theme'
                launch='Ember Pine   Idle   /   ultraviolet'
                expect(launch)
                for shortcut in [b'\x07\x14',b'\x07t']:  # Holding Ctrl or releasing it.
                    press(shortcut,'THEMES')
                    press(b'\x1b[B','Moonlake   Idle   /   tide')
                    press(b'e','STUDIO')
                    press(b'#','Editing accent')
                    press(b'123456\r','#123456')
                    if shortcut==b'\x07\x14':
                        press(b'q',launch)
                        assert active.read_text().strip()=='default'
                        assert not list((active.parent/'themes').glob('mix-*.json'))
                press(b'\r','Moonlake   Idle   /   mix-')
            elif fixture=='themed':
                expect('Moonlake   Idle   /   tide')
                press(b'\x07+', 'Activity')
                os.write(m,b'\x1b')
                drain(.15)
            elif fixture=='live themes':
                active=pathlib.Path(env['XDG_CONFIG_HOME'])/'nightdye'/'active-theme'
                tide='Moonlake   Idle   /   tide'
                ultraviolet='Pinwheel Galaxy   Idle   /   ultraviolet'
                paused='Pinwheel Galaxy  ‖   Idle   /   ultraviolet'
                def snapshot():
                    return {f:f.read_bytes() for f in active.parent.rglob('*') if f.is_file()}
                before=snapshot()
                expect('Fixture_ready')
                press(b'\x07','T  Themes')
                press(b'\x1b[B\r','GENERATOR')
                press(b'q',tide)
                press(b'\x07\r','THEMES')  # First action on reopening the menu.
                # Changing the highlight must repaint the existing chat before Enter,
                # even while the child is idle. Verify the actual foreground of "F".
                presets=json.loads((root/'terminal'/'presets.json').read_text())
                for preset,scene in zip(reversed(presets),['Pinwheel Galaxy','Ember Pine','Moonlake']):
                    press(b'\x1b[A',scene+'   Idle   /   '+preset['name'])
                    rgb=bytes.fromhex(preset['ui']['foreground'][1:])
                    fg=b';'.join(str(channel).encode() for channel in rgb)
                    assert re.search(rb'\x1b\[38;2;'+fg+rb'm(?:\x1b\[[0-9;]+m)*F',out)
                    assert 'LIVE PREVIEW' in readable() and 'Edited sky.js' in readable()
                    assert str(preset['brightness'])+'%' in readable()
                    assert 'Fixture_ready' in readable() and snapshot()==before
                    if preset['name']=='ultraviolet':
                        press(b'+]p',paused)
                        assert snapshot()==before
                press(b'\x1b',tide)  # Back to controls without applying.
                assert 'Edited sky.js' not in readable()
                assert snapshot()==before
                press(b't','THEMES')
                press(b'p','Moonlake  ‖   Idle   /   tide')
                press(b'\x1b[A',ultraviolet)
                press(b'-[p',paused)
                assert snapshot()==before
                press(b'\r',paused)
                assert active.read_text().strip()=='ultraviolet'
                profile=active.parent/'profiles'/'ultraviolet.json'
                assert json.loads(profile.read_text())=={'Idle':{'brightness':77,'speed':.9,'paused':True}}
                assert all(f.read_bytes()==data for f,data in before.items() if f!=active)
                # Moving the cursor over a background previews it without saving it.
                before=snapshot()
                first_scene=b'\x07\x1b[B\x1b[B'
                press(first_scene,'Moonlake  ‖   Idle   /   ultraviolet')
                assert snapshot()==before
                press(b'\x1b',paused)
                assert snapshot()==before
                press(first_scene+b'\x1b[B','Ember Pine  ‖   Idle   /   ultraviolet')
                os.write(m,b'\r')  # Confirm the second background and return to chat.
                press(b'\x07p','Ember Pine   Idle   /   ultraviolet')
                press(b't','THEMES')
                press(b'\x1b[B',tide)
                assert '81%' in readable()  # This activity has a saved brightness override.
                press(b'\r',tide)
                assert active.read_text().strip()=='tide'
                press(b'work\r','Moonlake   Working   /   tide')
                # Wrap from the saved theme to the default background.
                press(b'\x07t','THEMES')
                press(b'\x1b[B','Pinwheel Galaxy   Working')
                press(b'\r','Pinwheel Galaxy   Working')
                # A broken theme must not change the active choice or end the chat.
                damaged=active.parent/'themes'/'z-broken.json'
                damaged.write_text('{broken')
                press(b'\x07t\x1bOA','Theme unavailable')
                os.write(m,b'\r')
                press(b'q','Pinwheel Galaxy   Working')
                assert damaged.read_text()=='{broken'
                press(b'idle\r','Pinwheel Galaxy   Idle')
            elif fixture=='space':
                expect('Pinwheel Galaxy  ↻ Space')
                press(b'\x071','Moonlake   Idle')
            elif fixture=='reset':
                expect('Fixture')
                press(b'\x07\t','Ember Pine   Thinking')
                press(b'd','Thinking reset')
                press(b'z','Ember Pine   Thinking')
                press(b'd','Pinwheel Galaxy   Thinking')
                press(b'\x1b','Pinwheel Galaxy  ‖   Idle')
            elif fixture=='bad file':
                expect('Settings not saved')
                press(b'\x074','Orion Nebula   Idle')
            elif fixture=='override':
                expect('Helix Nebula')
                press(b'\x07+', 'Activity')
                os.write(m,b'\x1b')
                drain(.15)
            elif fixture=='configure':
                expect('Fixture')
                # Right on Brightness and Left on Speed adjust the focused value
                # instead of switching scenes. Exercise CSI and SS3 cursor keys.
                press(b'\x07r+\x1b[C]\x1bODpag','Pinwheel Galaxy  ‖   Idle')
                press(b'\x07\t','Thinking')
                press(b'e','Ember Pine   Thinking')
                press(b'\t','Working')
                press(b'n','Pixel Nebula   Working')
                press(b'\t','Waiting')
                press(b'o','Signal Ridge   Waiting')
                press(b'0','Plain text   Waiting')
                press(b'\x1b','Pinwheel Galaxy  ‖   Idle')
            else:
                expect('Pinwheel Galaxy  ‖   Idle')
                press(b'work\r','Pixel Nebula   Working')
                press(b'think\r','Ember Pine   Thinking')
                press(b'block\r','Plain text   Waiting')
                press(b'clear\r','Ember Pine   Thinking')
                press(b'idle\r','Pinwheel Galaxy  ‖   Idle')
            os.write(m,b'exit\r')
            assert drain(3,True)==0
        elif fixture:
            expect('PTY_ready')
            os.write(m,b'\x071')
            expect('Moonlake')
            os.write(m,b'\x075')
            expect('Night city')
            os.write(m,b'\x07n')
            expect('Pixel Nebula')
            os.write(m,b'\x07e')
            expect('Ember Pine')
            os.write(m,b'\x07o')
            expect('Signal Ridge')
            os.write(m,b'\x07g')
            expect('Pinwheel Galaxy')
            resize(121,42)
            os.kill(p.pid,signal.SIGWINCH)
            drain(.25)
            os.write(m,'hello ☀\r'.encode())
            expect('OK_fixture')
            assert drain(3,True)==0
        elif '--preview' in args:
            expect('›3 Pinwheel Galaxy')
            os.write(m,b'c')
            expect('Show stars')
            os.write(m,b'c')
            drain(.15)
            # Wrap through just the four starters before opening the full list.
            for label in ['4 Orion Nebula', '1 Moonlake', '2 Ember Pine', '3 Pinwheel Galaxy', '4 Orion Nebula']:
                os.write(m,b'\x1b[C')
                expect('›' + label)
            os.write(m,b'l')
            expect('Show starters')
            os.write(m,b'4')
            expect('Orion Nebula   Preview')
            os.write(m,b'\x1b[C')
            expect('Galaxy   Preview')
            for key, name in [('i','Digital rain'),('w','Neon waves'),('h','Embers'),('5','Night city'),
                              ('6','Aurora'),('4','Orion Nebula'),('8','Veil Nebula'),('9','Helix Nebula'),
                              ('s','Saturn'),('b','Black hole'),('f','Starflight'),('n','Pixel Nebula'),
                              ('2','Ember Pine'),('o','Signal Ridge'),('3','Pinwheel Galaxy'),('1','Moonlake')]:
                os.write(m,key.encode())
                expect(name + '   Preview')
            # The old R shortcut cannot change rotation in Preview or controls.
            press(b'g','Pinwheel Galaxy')
            press(b'r\x1b[C','Orion Nebula   Preview')
            press(b'\x07r','NIGHTDYE')
            drain(.1)
            press(b'\x1b[I','Orion Nebula   Preview')  # Inspect the whole menu after a repaint.
            assert 'NIGHTDYE' in readable() and 'Rotate' not in readable() and '↻' not in readable()
            os.write(m,b'p')
            expect('aused')
            os.write(m,b'0')
            expect('Plain text')
            os.write(m,b'\x1b')
            drain(.15)
            os.write(m,b'q')
            assert drain(3,True)==0
        else:
            expect('Codex',10)
            press(b'\x07','T  Themes')
            press(b'\x14','THEMES')
            press(b'e','STUDIO')
            press(b'q','Pinwheel Galaxy')
            press(b'\x07x','GENERATOR')
            press(b'q','Pinwheel Galaxy')
            press(b'\x07t','THEMES')
            press(b'\x1b[B','/   lagoon')
            press(b'\r','/   lagoon')
            os.write(m,b'\x07n')
            expect('Pixel Nebula')
            os.write(m,b'\x073')
            expect('Pinwheel Galaxy')
            os.write(m,b'\x03')
            drain(.35)
            if p.poll() is None:os.write(m,b'\x03')
            drain(5,True)
        assert normal==termios.tcgetattr(s),'terminal modes were not restored'
        if args[:1]==['generate']: print('PASS  Unnamed generator',fixture)
        elif args[:1]==['preview']: print('PASS  Preview theme selection, generator discard and sample restore')
        elif 'studio' in args: print('PASS  Studio',args[1])
        elif isinstance(fixture,str): print('PASS  State preferences',fixture)
        elif fixture: print('PASS  Fixture PTY, scene changes, resize, Unicode input and exit')
        elif '--preview' in args: print('PASS  Preview, sample chat, all seventeen scenes, settings and restore')
        else: print('PASS  Installed Codex CLI, Themes, Studio, Generator, live scene switch and restore')
    finally:
        if p.poll() is None:
            p.terminate();drain(2,True)
        os.close(m);os.close(s)
with tempfile.TemporaryDirectory() as folder:
    env=dict(os.environ,CODEX_HOME=folder,XDG_CONFIG_HOME=folder,XDG_CACHE_HOME=str(pathlib.Path(folder)/'cache'),TERM='xterm-256color',TERM_PROGRAM='Apple_Terminal')
    # Keep this isolated CLI smoke test from starting a long-lived server.
    if '--fixtures-only' not in sys.argv:
        # Live shortcut tests write preferences. Start the fixtures from a clean profile.
        live_env = dict(env, XDG_CONFIG_HOME=str(pathlib.Path(folder) / 'live-config'))
        check(['--','--no-daemon'], live_env)
    # Use single-word markers. Incremental redraws can skip unchanged spaces
    # by moving the cursor, so those spaces never reach readable().
    fake=pathlib.Path(folder)/'codex'
    fake.write_text('''#!/bin/sh
test -t 0 || exit 2
test "$#" -eq 0 || exit 3
test "$(stty size)" = '30 102' || exit 4
printf 'PTY_ready\\n'
read test
test "$test" = 'hello ☀' || exit 5
test "$(stty size)" = '41 121' || exit 6
printf '\\nOK_fixture\\n'
sleep .2
''')
    fake.chmod(0o755)
    env['PATH']=folder+':'+env['PATH']
    check([],env,True)
    fake.write_text(r'''#!/bin/sh
test "$#" -eq 0 || exit 3
stty -echo
printf 'Fixture_ready\n'
while IFS= read -r command; do
    case "$command" in
        history) printf '\033[?2004h'; i=0
            while [ "$i" -lt 55 ]; do printf 'History %s\n' "$i"; i=$((i+1)); done
            printf 'End_of_history\n' ;;
        'Hello!') printf 'Typed_once\n' ;;
        "$(printf '\033[200~a\007b\033[201~')") printf 'Pasted_once\n' ;;
        work) printf '\033]7501;state=working:app=codex\033\\' ;;
        think) printf 'Thinking (2s • esc to interrupt)' ;;
        block) printf '\033]7501;state=blocked:app=codex:kind=permission:id=1\033\\' ;;
        clear) printf '\033]7501;state=clear:id=1\033\\' ;;
        idle) printf '\033[2J\033[H\033]7501;state=idle:app=codex\033\\' ;;
        exit) exit 0 ;;
        *) exit 4 ;;
    esac
done
''')
    prefs=pathlib.Path(folder)/'nightdye'/'preferences.json'
    for case in ['scrollback','draft recovery','gallery']:
        check([],dict(env,XDG_CONFIG_HOME=str(pathlib.Path(folder)/case)),case)
    prefs.unlink()
    check(['--default-space'],env,'configure')
    saved=json.loads(prefs.read_text())
    assert saved['Idle']==dict(scene='pinwheel',brightness=68,speed=.8,paused=True,plain=False),saved
    assert saved['Waiting']==dict(scene='observatory',plain=True)
    legacy=dict(saved,Idle=dict(saved['Idle'],cycle='All'))
    prefs.write_text(json.dumps(legacy))
    check([],env,'restore')
    assert json.loads(prefs.read_text())==legacy  # Ignore old rotation without rewriting on load.
    check(['--preview'],env)
    assert json.loads(prefs.read_text())==legacy
    check(['--scene','helix'],env,'override')
    saved['Idle']['brightness']=73
    assert json.loads(prefs.read_text())==saved
    check([],env,'reset')
    del saved['Thinking']
    assert json.loads(prefs.read_text())==saved
    prefs.write_text('{broken')
    check([],env,'bad file')
    assert prefs.read_text()=='{broken'

    check(['studio','discard'],env)
    assert not (prefs.parent/'active-theme').exists()
    assert not (prefs.parent/'themes'/'discard.json').exists()
    check(['studio','tide'],env)
    assert (prefs.parent/'active-theme').read_text().strip()=='tide'
    theme=json.loads((prefs.parent/'themes'/'tide.json').read_text())
    assert theme['scene']=='moonlake'
    assert theme['ui']['accent']=='#aa88ff'
    check(['--default-space'],env,'themed')
    assert json.loads((prefs.parent/'profiles'/'tide.json').read_text())=={'Idle':{'brightness':81}}
    check(['--space'],dict(env,XDG_CONFIG_HOME=str(pathlib.Path(folder)/'space-config')),'space')
    check(['--default-space'],env,'live themes')
    assert (prefs.parent/'active-theme').read_text().strip()=='default'
    assert json.loads((prefs.parent/'profiles'/'ultraviolet.json').read_text())=={
        'Idle':{'scene':'pine','plain':False,'brightness':77,'speed':.9,'paused':False}}
    assert json.loads((prefs.parent/'profiles'/'tide.json').read_text())=={'Idle':{'brightness':81}}
    assert prefs.read_text()=='{broken'
    check(['--theme','ultraviolet'],env,'live editor')
    copy=(prefs.parent/'active-theme').read_text().strip()
    assert copy.startswith('mix-')
    edited=json.loads((prefs.parent/'themes'/(copy+'.json')).read_text())
    assert edited['seed']==theme['seed'] and edited['ui']==dict(theme['ui'],accent='#123456')
    assert json.loads((prefs.parent/'themes'/'tide.json').read_text())==theme

    # Generated drafts have a fresh home. Discarding should leave it empty.
    config=pathlib.Path(folder)/'generator-config'
    gen_env=dict(env,XDG_CONFIG_HOME=str(config))
    generate=['generate','--seed','first light']
    check(generate,gen_env,'discard')
    check(['preview','--scene','pine','--sample'],gen_env)
    assert not config.exists()
    check(generate,gen_env,'save')
    settings=config/'nightdye'
    active=settings/'active-theme'
    first=active.read_text().strip()
    assert first.startswith('mix-')
    original=settings/'themes'/(first+'.json')
    design=original.read_bytes()
    assert json.loads(design)['seed']=='first light'
    profile=settings/'profiles'/(first+'.json')
    profile.parent.mkdir(exist_ok=True)
    saved={'Idle':{'scene':'pine','brightness':49}}
    profile.write_text(json.dumps(saved))
    check([],gen_env,'live generator')
    second=active.read_text().strip()
    assert second.startswith('mix-') and second!=first
    assert {p.stem for p in original.parent.glob('*.json')}=={first,second}
    assert json.loads((original.parent/(second+'.json')).read_text())['ui']['accent']=='#aa88ff'
    assert original.read_bytes()==design and json.loads(profile.read_text())==saved
