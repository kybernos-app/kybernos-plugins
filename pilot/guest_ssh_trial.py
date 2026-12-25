"""Run three temporary SSH clients and servers inside the dedicated smoke guest. No listener."""
import socket
import threading
from contextlib import ExitStack
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory

import paramiko
from guest_smoke import MEMBERS, docker
from member_access import Access, serve_connection
from member_bridge import bridge
from member_linux import require
from member_runtime import create_argv


def trial():
    host = paramiko.ECDSAKey.generate()
    keys = {person: paramiko.ECDSAKey.generate() for _, person, _ in MEMBERS}
    access = Access({p: k.asbytes() for p, k in keys.items()}, keys.__contains__)
    image = docker('image', 'image', 'inspect', '-f', '{{.Id}}', 'kybernos-computer:current')
    with ExitStack() as stack:
        shared = Path(stack.enter_context(TemporaryDirectory(dir='/run')))
        shared.chmod(0o1777)
        containers = {}
        for name, person, uid in MEMBERS:
            require(docker('running', 'inspect', '-f', '{{.State.Running}} {{.Image}} {{.Config.User}}', name)
                    == f'true {image} {uid}:{uid}', 'unexpected-kaby')
            args = create_argv(person, uid, image, shell=True)
            cid = docker('create', 'create', '--mount', f'type=bind,src={shared},dst=/team', *args[2:])
            containers[person] = cid
            stack.callback(docker, 'cleanup', 'rm', '-f', cid)

        def attach(transport, policy, channel):
            return access.attach(transport, policy, channel, lambda p, ch: bridge(containers[p], ch))

        channels = []
        for person, key in keys.items():
            server, client = socket.socketpair()
            thread = threading.Thread(target=partial(serve_connection, server, host, access, attach), daemon=True)
            thread.start()
            stack.callback(thread.join, 6)
            t = paramiko.Transport(client)
            stack.callback(t.close)
            t.connect(hostkey=host, username=person, pkey=key)
            ch = t.open_session(timeout=8)
            ch.settimeout(12)
            ch.invoke_shell()
            channels.append(ch)

        def expect(ch, command):
            ch.sendall((command + ' && echo verified || echo refused\n').encode())
            require(ch.makefile('rb', 0).readline(64) == b'verified\n', 'shell-check')

        for ch, (_, person, uid) in zip(channels, MEMBERS):
            expect(ch, f'test "$(id -u)" = {uid} && test "$(cat .smoke-*)" = {person} && '
                   f'echo {uid} > /team/{uid}')
        require(len(access.sessions) == 3, 'concurrency')
        for ch in channels:
            expect(ch, 'test "$(cat /team/21* | xargs)" = "21001 21002 21003"')
        access.revoke(MEMBERS[1][1])
        channels[1].settimeout(4)
        require(channels[1].recv(1) == b'' and len(access.sessions) == 2, 'withdrawal')
        for ch in (channels[0], channels[2]):
            expect(ch, 'test -r /team/21002')
    print('PASS: 3 simultaneous SSH shells, private Kaby markers, shared scratch, withdrawal 3 -> 2')


if __name__ == '__main__':
    trial()
