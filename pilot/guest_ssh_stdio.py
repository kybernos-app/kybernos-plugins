"""Operator-only offline SSH for the three synthetic guest_smoke identities. No TCP listener.

Run once per incoming stream via a trusted Incus operator. Never distribute the outer SSH identity.
The root-only installation holds host_key and a keys directory of three OpenSSH public keys.
"""
import base64
import fcntl
import logging
import os
import re
import socket
import threading
from pathlib import Path

import paramiko
from guest_smoke import MEMBERS, docker
from member_access import Access, serve_connection
from member_bridge import bridge
from member_linux import require
from member_runtime import create_argv

ROOT = Path('/opt/kb-private-pilot')
TEAM = Path('/srv/kybernos/data/pilot-team')


def main():
    logging.disable(logging.CRITICAL)
    require(os.geteuid() == 0 and ROOT.lstat().st_uid == 0 and ROOT.lstat().st_mode == 0o40700, 'operator')
    require(TEAM.lstat().st_uid == 0 and TEAM.lstat().st_mode == 0o41777, 'team')
    host = paramiko.Ed25519Key.from_private_key_file(str(ROOT / 'host_key'))
    members = {person: (name, uid) for name, person, uid in MEMBERS}

    def public(person):
        path = ROOT / 'keys' / person
        require(path.lstat().st_uid == 0 and path.lstat().st_mode == 0o100600, 'key-file')
        kind, data = path.read_text('ascii').split()
        require(kind == 'ssh-ed25519', 'key-kind')
        return base64.b64decode(data, validate=True)

    keys = {p: public(p) for p in members}
    require(host.asbytes() not in keys.values(), 'host-key')
    access = Access(keys, lambda p: public(p) == keys[p])
    image = docker('image', 'image', 'inspect', '-f', '{{.Id}}', 'kybernos-computer:current')
    require(re.fullmatch('sha256:[0-9a-f]{64}', image), 'image')

    def start(person, channel):
        name, uid = members[person]
        lock = (ROOT / (person + '.lock')).open('a')
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        state = docker('state', 'inspect', '-f', '{{.State.Running}} {{.Image}} {{.Config.User}} {{.HostConfig.NetworkMode}}', name)
        require(state == f'true {image} {uid}:{uid} none', 'member')
        args = create_argv(person, uid, image, shell=True)
        cid = docker('create', 'create', '--mount', f'type=bind,src={TEAM},dst=/team', *args[2:])
        require(re.fullmatch('[0-9a-f]{64}', cid), 'container')
        try:
            stop_client = bridge(cid, channel)
        except BaseException:
            docker('remove', 'rm', '-f', cid)
            raise

        def stop():
            try:
                stop_client()
            finally:
                docker('remove', 'rm', '-f', cid)
                lock.close()
        return stop

    def attach(transport, policy, channel):
        return access.attach(transport, policy, channel, start)

    server, peer = socket.socketpair()

    def receive():
        try:
            while chunk := os.read(0, 32768):
                peer.sendall(chunk)
        finally:
            peer.shutdown(socket.SHUT_WR)

    def send():
        try:
            while chunk := peer.recv(32768):
                while chunk:
                    chunk = chunk[os.write(1, chunk):]
        finally:
            peer.shutdown(socket.SHUT_RDWR)

    with server, peer:
        threading.Thread(target=receive, daemon=True).start()
        outgoing = threading.Thread(target=send, daemon=True)
        outgoing.start()
        try:
            serve_connection(server, host, access, attach)
        finally:
            server.close()
            outgoing.join(3)


if __name__ == '__main__':
    main()
