"""Run the inspector against Kybernos's own disposable server over a private socket pair."""
from email.message import Message
import json
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
from unittest.mock import patch
from uuid import uuid4

import dev_inspection as dev
from dev_chat import totals
from profiles import NODE, clean_env


def exercise(wire):
    def receive():
        value = json.loads(wire.readline(2 * dev.MAX_BYTES))
        if 'failed' in value:
            stage = value['failed']
            if stage in ('setup','start','weak-approval','mfa','team','settings','limits','credential',
                         'model','approval','claim','replay','session-pin','protocol','usage-write','usage-read',
                         'revoke','browser-survives','cleanup'):
                print('Failed server check:', stage, file=sys.stderr)
            raise RuntimeError()
        return value

    def send(path, authorization):
        wire.write((json.dumps(dict(path=path, authorization=authorization)) + '\n').encode())
        wire.flush()

    class LocalConnection:
        def __init__(self, host, timeout):
            dev.require(host == dev.HOST and 0 < timeout <= 5)

        def request(self, method, path, headers):
            dev.require(method == 'GET')
            self.path = path
            send(path, headers['Authorization'])

        def getresponse(self):
            reply = receive()
            self.status = reply['status']
            self.headers = Message()
            self.headers['Content-Type'] = reply['type']
            self.body = reply['body'].encode()
            if self.status == 200 and self.path.startswith('/v1/workspaces/' + identity.space + '/llm/usage?'):
                ledger.append(json.loads(self.body))
            return self

        def read(self, size): return self.body[:size]
        def close(self): pass

    ledger = []
    config = receive()
    identity = dev.Binding(config['account'], config['space'], config['device'])
    token = config['bearer']
    header = 'Bearer ' + token
    with patch.object(dev, 'HTTPSConnection', LocalConnection), patch.object(socket, 'socket', side_effect=PermissionError), \
            patch.object(socket, 'getaddrinfo', side_effect=PermissionError):
        for field in ('account','space','device'):
            wrong = dev.Binding(**{**vars(identity), field: str(uuid4())})
            try: dev.inspect_device(token, wrong)
            except PermissionError: continue
            raise RuntimeError('Foreign binding accepted')
        receipt = dev.inspect_device(token, identity)
        dev.require(receipt.pin == tuple(config['pin']))
        dev.require(receipt.matches(dev.inspect_device(token, identity)))
        try: dev.confirm_revoked(token, receipt)
        except PermissionError: pass
        else: raise RuntimeError('Live device mistaken for revoked')
        send('record-fixture-usage', header)
        usage = receive()['usage']
        dev.require(totals(usage, identity.account, receipt.pin[0]) == [1,11,2])
        try: dev.inspect_device(token, identity)
        except PermissionError: pass
        else: raise RuntimeError('Zero-cost activity mistaken for an unused team')
        dev.require(len(ledger) == 3 and ledger[-1] == usage)
        send('revoke', header)
        dev.require(receive() == {'revoked': True})
        dev.confirm_revoked(token, receipt)
        send('finish', header)
        dev.require(receive() == {'done': True})


def run(server):
    parent, child = socket.socketpair()
    with parent, child, tempfile.TemporaryDirectory(prefix='business-device-') as home:
        parent.settimeout(45)
        command = [NODE, str(Path(__file__).with_name('auth')/'start.mjs'), str(server),
                   '--device-contract', str(child.fileno())]
        proc = subprocess.Popen(command, env={'PATH':clean_env(server)['PATH'], 'HOME':home, 'TMPDIR':home},
                                stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                pass_fds=(child.fileno(),))
        child.close()
        try:
            with parent.makefile('rwb') as wire:
                exercise(wire)
        finally:
            parent.close()
            proc.stdin.close()
            try: proc.wait(timeout=30)
            except subprocess.TimeoutExpired:
                proc.terminate()
                proc.wait(timeout=20)
                raise
            dev.require(proc.returncode == 0 and not list(Path(home).glob('kb-auth-fixture-*')))


if __name__ == '__main__':
    try:
        run(Path(sys.argv[1]).resolve(strict=True))
    except Exception:
        print('Device trial failed; no server payload logged', file=sys.stderr)
        sys.exit(1)
    print('Disposable device contract verified; no inference')
