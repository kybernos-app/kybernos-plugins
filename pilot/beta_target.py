"""Resolve only the explicitly selected Beta pilot, never a general SSH target."""
import ipaddress
import os
from pathlib import Path
import re
import shlex
import stat
import subprocess


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def private(path, directory=False):
    info = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    require(kind(info.st_mode) and info.st_uid == os.getuid() and not info.st_mode & 0o077,
            'Expected an operator-owned private Beta directory or file')


def resolve_alias(root):
    # Do not execute config directives, include other files, ask an SSH agent,
    # or try each address in known_hosts. Only the dedicated alias is eligible.
    private(root, directory=True)
    matches = list(root.glob('kim-beta.*'))
    require(len(matches) == 1, 'Expected exactly one dedicated Beta profile')
    folder = matches[0]
    private(folder, directory=True)
    for name in ('config', 'id_ed25519', 'known_hosts'):
        private(folder/name)
    fields = {}
    aliases = set()
    active = False
    for line in (folder/'config').read_text(encoding='utf-8').splitlines():
        parts = line.strip().split(None, 1)
        if not parts or parts[0].startswith('#'):
            continue
        require(len(parts) == 2, 'Invalid Beta profile entry')
        key, value = parts[0].lower(), parts[1]
        require(key not in ('include', 'match'), 'Indirect SSH configuration is not supported')
        if key == 'host':
            alias = value.lower()
            require(re.fullmatch(r'[a-z0-9._-]+', alias) and alias not in aliases,
                    'Ambiguous Beta host selection')
            aliases.add(alias)
            active = alias == 'kim-beta'
        elif active:
            require(key not in fields, 'Duplicate Beta host setting')
            fields[key] = value
        elif not aliases:
            raise RuntimeError('Global SSH configuration not allowed')
    expected = dict(user='ubuntu', identityfile=str(folder/'id_ed25519'),
                    userknownhostsfile=str(folder/'known_hosts'), identitiesonly='yes',
                    stricthostkeychecking='yes')
    require(all(fields.get(key) == value for key, value in expected.items()),
            'Missing or inconsistent dedicated Beta alias')
    require(set(fields) <= set(expected) | {'hostname','forwardagent','forwardx11','clearallforwardings','connecttimeout'},
            'Unexpected Beta host directive')
    host = str(ipaddress.IPv4Address(fields.get('hostname','')))
    check = subprocess.run(['/usr/bin/ssh-keygen','-F',host,'-f',str(folder/'known_hosts')],
                           capture_output=True, timeout=5)
    require(check.returncode == 0, 'No pinned Beta host in dedicated trust file')
    return {'KIM_BETA_IPV4':host, 'KIM_BETA_SSH_DIR':str(folder)}


def ssh_args(settings):
    keys = Path(settings['KIM_BETA_SSH_DIR']).resolve(strict=True)
    host = str(ipaddress.IPv4Address(settings['KIM_BETA_IPV4']))
    return ['/usr/bin/ssh','-F','/dev/null','-T','-i',str(keys/'id_ed25519'),
            '-o','IdentitiesOnly=yes','-o','IdentityAgent=none','-o','BatchMode=yes',
            '-o','ClearAllForwardings=yes','-o','StrictHostKeyChecking=yes',
            '-o','GlobalKnownHostsFile=/dev/null','-o','UserKnownHostsFile='+str(keys/'known_hosts'),
            '-o','UpdateHostKeys=no','-o','ConnectTimeout=8','-o','ServerAliveInterval=10',
            '-o','ServerAliveCountMax=3','ubuntu@'+host]


# Separate read-only SSH connection before and after the existing supervisor.
# No machine names, addresses, volume identifiers or SSH diagnostics in logs.
INVENTORY = '''import hashlib,json,os,socket,subprocess
if socket.gethostname().split('.')[0]!='kim-beta-20261217' or os.getuid()!=0:
    raise SystemExit(2)
def rows(*args):
    result=subprocess.run(['/usr/bin/incus',*args],capture_output=True,check=True,timeout=25,text=True)
    lines=sorted(result.stdout.splitlines())
    if any('kb-trial-' in line for line in lines): raise SystemExit(3)
    return lines
instances=rows('list','-c','n','-f','csv')
volumes=rows('storage','volume','list','kim','-c','tn','-f','csv')
print(hashlib.sha256(json.dumps([instances,volumes]).encode()).hexdigest())
'''


def inventory(settings):
    remote = shlex.join(['sudo','-n','/usr/bin/python3','-I','-c',INVENTORY])
    result = subprocess.run([*ssh_args(settings),remote],stdin=subprocess.DEVNULL,
                            capture_output=True,timeout=70)
    require(result.returncode == 0 and re.fullmatch(rb'[0-9a-f]{64}\n',result.stdout),
            'Beta identity, connection or clean inventory not confirmed')
    return result.stdout
