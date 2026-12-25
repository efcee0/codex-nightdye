"""Exercise the shell installer and launch routing with a temporary zsh home."""
from pathlib import Path
import fcntl
import json
import os
import pty
import select
import struct
import subprocess
import tempfile
import termios
import time

root = Path(__file__).resolve().parents[1]

def attach_terminal():
    # The runner can have no controlling terminal. Give interactive zsh the
    # slave as its controlling terminal so it can manage foreground jobs.
    os.setsid()
    fcntl.ioctl(0, termios.TIOCSCTTY, 0)


with tempfile.TemporaryDirectory() as td:
    folder = Path(td)
    env = dict(os.environ, ZDOTDIR=td, HOME=td, CODEX_HOME=td, XDG_CONFIG_HOME=td, XDG_CACHE_HOME=str(folder / "cache"),
               TERM='xterm-256color', TERM_PROGRAM='test-terminal',
               PATH=td + ':' + os.environ['PATH'], SHELL_SESSION_HISTORY='0')
    env.pop('NIGHTDYE_SCENE', None)
    env.pop('AFTERGLOW_SCENE', None)
    rc = folder / '.zshrc'
    original = '# previous config\nexport UNRELATED=kept\n'
    rc.write_text(original)
    fake = folder / 'codex'
    fake.write_text("""#!/usr/bin/env python3
import os, sys, json
with open('result.json', 'w') as result:
    json.dump([os.environ.get('UNRELATED'), os.environ.get('TERM_PROGRAM'), sys.argv[1:]], result)
print('hello from test codex',flush=True)
""")
    fake.chmod(0o755)

    def configure(command):
        message = subprocess.check_output([root / 'nightdye', command], cwd=td, env=env)
        assert (b'Ctrl-G' in message) == (command == 'enable'), message

    def check(args, wrapped, *, tty=True, bypass=False, fixed=None):
        # Read our test .zshrc without sourcing the host's global startup files.
        program = ['zsh', '-dic', ('command ' if bypass else '') + 'codex "$@"', 'autostart-test', *args]
        result = folder / 'result.json'
        result.unlink(missing_ok=True)
        if tty:
            master,slave = pty.openpty()
            # macOS can report a readable PTY on hangup with no bytes left.
            os.set_blocking(master, False)
            fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack('HHHH',25,96,0,0))
            try:
                p = subprocess.Popen(program,stdin=slave,stdout=slave,stderr=slave,cwd=td,env=env,
                                     preexec_fn=attach_terminal)
                output = bytearray()
                deadline = time.monotonic()+12
                while time.monotonic()<deadline:
                    if select.select([master],[],[],.03)[0]:
                        try:
                            chunk = os.read(master,65536)
                        except BlockingIOError:
                            chunk = b''
                        if chunk:
                            output.extend(chunk)
                            continue
                    if p.poll() is not None:
                        break
                if p.poll() is None:
                    p.kill()
                    p.wait()
                    raise AssertionError(('zsh timed out',args,output[-600:]))
                assert p.returncode==0, output[-400:]
                if fixed:
                    assert fixed in output and b'Space' not in output, args
                else:
                    assert (b'Pinwheel Galaxy' in output) == wrapped, args
                    assert b'Space' not in output, args
            finally:
                os.close(slave)
                os.close(master)
        else:
            out = subprocess.check_output(program,cwd=td,env=env,stdin=subprocess.DEVNULL,timeout=12)
            assert out==b'hello from test codex\n'
        assert json.loads(result.read_text())==['kept','Nightdye' if wrapped else 'test-terminal',args],args

    configure('enable')
    configure('enable')
    assert rc.read_text().count('function codex {')==1
    block = rc.read_text()[len(original):]
    assert '# >>> Nightdye for Codex >>>' in block
    legacy = block.replace('Nightdye for Codex', 'Afterglow for Codex').replace('!= Nightdye &&', '!= Afterglow &&')
    suffix = 'export ALSO_KEPT=yes\n'
    for unsafe in [legacy.replace('command codex', 'command my-codex'),
                   legacy.replace('auto.zsh', 'elsewhere.zsh'), legacy + legacy,
                   legacy + block, block + block, legacy + 'alias codex=other\n']:
        rc.write_text(original + unsafe)
        result = subprocess.run([root / 'nightdye', 'enable'], cwd=td, env=env, capture_output=True)
        assert result.returncode != 0 and b'No changes made' in result.stderr
        assert rc.read_text() == original + unsafe
    rc.write_text(original + legacy + suffix)
    configure('enable')
    configure('enable')
    assert rc.read_text() == original + block + suffix
    print('PASS  Legacy startup upgrade, edited blocks, duplicates and conflicts')
    for args in [[],['resume','--last'],['fork','thread'],['agents'],['-C','a b','resume','exec'],
                 ['--model','exec','a prompt with $ and "quotes"'],['--','review'],
                 ['-c','name="test"','resume'],['--enable','test','--disable','other']]:
        check(args,True)
    for args in [['exec','echo'],['e','resume'],['--version'],['--help'],['app-server'],
                 ['-m','sample','review'],['resume','--help'],['-c','name="test"','exec'],
                 ['login'],['doctor'],['--no-alt-screen']]:
        check(args,False)
    check([],False,tty=False)
    check([],False,bypass=True)
    prefs = folder / 'nightdye' / 'preferences.json'
    prefs.parent.mkdir()
    prefs.write_text(json.dumps({'Idle': {'scene':'pine','cycle':'Space'}}))
    check([],True,fixed=b'Ember Pine')
    check(['resume','--last'],True,fixed=b'Ember Pine')
    env['AFTERGLOW_SCENE']='moonlake'
    check([],True,fixed=b'Moonlake')
    env['NIGHTDYE_SCENE']='orion'
    check([],True,fixed=b'Orion Nebula')
    check(['resume','--last'],True,fixed=b'Orion Nebula')
    check(['exec','echo'],False)
    del env['NIGHTDYE_SCENE']
    del env['AFTERGLOW_SCENE']
    configure('disable')
    configure('disable')
    assert rc.read_text()==original + suffix
    check([],False)
    print('PASS  New and resumed chats, forks, agent view, passthrough, quoted arguments, reruns and removal')
