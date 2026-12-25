"""One trusted synthetic workload on KIM beta only. No listening socket or persistent install."""
import json
import os
import re
import select
import socket
import subprocess
import sys
import time
from pathlib import Path

IMAGE = 'b31e72985f5bda8f0027563f78948b6fa76e31f858effb425eca3dadd513698a'
GUEST = '''import os,sys,json,resource
from pathlib import Path
assert os.getuid()==os.getgid() and 61184 <= os.getuid() <= 65519
assert 0 not in os.getgroups()
assert set(os.listdir('/sys/class/net'))=={'lo'}
assert not Path('/var/run/docker.sock').exists()
assert not Path('/dev/incus/sock').exists()
assert not Path('/mnt/work').is_mount() and not Path('/mnt/dsh').is_mount()
assert not any(' - '+kind+' ' in Path('/proc/self/mountinfo').read_text() for kind in ['9p','nfs','cifs'])
assert not any(' '+mount+' ' in Path('/proc/self/mountinfo').read_text() for mount in ['/work','/dsh'])
assert int(next(l for l in Path('/proc/self/status').read_text().splitlines() if l.startswith('CapEff:')).split()[1],16)==0
assert os.cpu_count()==1
resource.setrlimit(resource.RLIMIT_NPROC,(32,32))
resource.setrlimit(resource.RLIMIT_AS,(128*1024**2,128*1024**2))
resource.setrlimit(resource.RLIMIT_CPU,(3,3))
marker=Path('/tmp/kb-mission-marker')
assert not marker.exists()
print(Path('/proc/sys/kernel/random/boot_id').read_text().strip(),flush=True)
print('READY',flush=True)
states=json.loads(sys.stdin.readline(16384))
assert type(states)==list and len(states)<=1000 and all(s in ('planned','in_progress','done') for s in states)
with marker.open('x') as f: f.write('synthetic')
os.umask(0o077)
with open('/tmp/statuses.csv','x',encoding='ascii') as f:
    f.write('status\\n'+''.join(s+'\\n' for s in states))
rows=Path('/tmp/statuses.csv').read_text('ascii').splitlines()[1:]
with open('/tmp/report.csv','x',encoding='ascii') as f:
    f.write('status,count\\n'+''.join(s+','+str(rows.count(s))+'\\n' for s in ('planned','in_progress','done')))
summary={'total':len(rows),'completed':rows.count('done'),'report':Path('/tmp/report.csv').read_text('ascii')}
print('COMPUTED',flush=True)
if sys.stdin.readline(16)=='RELEASE\\n': print(json.dumps(summary),flush=True)
'''


def require(value, message):
    if not value:
        raise RuntimeError(message)


def incus(*args, timeout=30):
    p = subprocess.run(['/usr/bin/incus',*args],stdin=subprocess.DEVNULL, capture_output=True,text=True,timeout=timeout)
    if p.returncode:
        raise RuntimeError('Incus '+args[0]+': '+p.stderr[:220])
    return p.stdout


def metadata(name):
    # Get the instance definition directly, without waiting for guest telemetry.
    info = json.loads(incus('query','/1.0/instances/'+name))
    require(info['name']==name,'Missing trial')
    return info


def inventory():
    return set(incus('list','-c','n','-f','csv').splitlines())


def wait_input(deadline):
    require(select.select([sys.stdin],[],[],max(0,deadline-time.monotonic()))[0], 'Lease expired')
    return sys.stdin.buffer.readline(16384)


def run(job, peer='', mode='cold'):
    require(socket.gethostname().split('.')[0]=='kim-beta-20261217' and os.getuid()==0,'Not beta')
    require(re.fullmatch('[0-9a-f]{32}',job),'Bad ID')
    require(mode in ('cold','warm','recovery') and (not peer or mode=='warm'),'Invalid mode')
    require(Path('/dev/kvm').is_char_device() and os.getloadavg()[0]<4,'Host not ready')
    free = int(next(l for l in Path('/proc/meminfo').read_text().splitlines() if l.startswith('MemAvailable:')).split()[1])
    require(free>8*1024**2,'Reserve required')
    require(not peer or (peer!=job and re.fullmatch('[0-9a-f]{32}',peer)),'Invalid peer')
    # Reserve one of two host-local pilot slots until cleanup, independently of Incus locks.
    slot=1 if peer and job>peer else 0
    gate=socket.socket(socket.AF_UNIX,socket.SOCK_DGRAM)
    gate.bind('\0kybernos-beta-trial-'+str(slot))
    permitted={'kb-trial-'+peer} if peer else set()
    before = inventory()-permitted
    require(not any(n.startswith('kb-trial-') for n in before),'Unreconciled trial')
    disks=incus('storage','volume','list','kim','-f','csv')
    require(not any('kb-trial-' in line and not any(p in line for p in permitted) for line in disks.splitlines()),'Unreconciled disk')
    name = 'kb-trial-'+job
    # Keep the host lock in a separate parent. A lost worker never owns cleanup by itself.
    pid=os.fork()
    if pid==0:
        worker(job,name,mode)
        os._exit(0)
    _,status=os.waitpid(pid,0)
    cleanup_start=time.monotonic()
    remaining=inventory()
    recovered=False
    if name in remaining:
        info=metadata(name)
        require(info['ephemeral'] and not info['profiles'] and info['config'].get('user.kb_trial')==job
                and list(info['devices'])==['root'] and info['devices']['root'].get('pool')=='kim'
                and info['type']=='virtual-machine','Refusing unrelated target')
        checked=time.monotonic()
        incus('delete',name,'--force',timeout=45)
        removed=time.monotonic()
        recovered=True
    after=inventory()-permitted
    require(name not in after and before==after,'Inventory changed; review required')
    require(name not in incus('storage','volume','list','kim','-f','csv'),'Trial disk remains')
    if recovered:
        print('check=%.3fs remove=%.3fs verify=%.3fs'%(checked-cleanup_start,removed-checked,time.monotonic()-removed),file=sys.stderr)
    print('CLEAN '+job,file=sys.stderr,flush=True)
    if mode=='recovery':
        require(recovered and os.waitstatus_to_exitcode(status)==79,'No recovery evidence')
    else:
        require(status==0,'Worker exited unexpectedly')


def worker(job,name,mode):
    started = time.monotonic()
    deadline = started+110
    child = None
    try:
        incus('init','local:'+IMAGE,name,'--vm','--ephemeral','--no-profiles','-s','kim',
              '-c','user.kb_trial='+job,'-c','limits.cpu=1','-c','limits.memory=1GiB',
              '-c','boot.autostart=false',timeout=50)
        info=metadata(name)
        require(info['ephemeral'] and not info['profiles'] and info['config']['user.kb_trial']==job,'Wrong instance')
        devices=info['devices']
        require(list(devices)==['root'] and devices['root']['type']=='disk' and devices['root']['pool']=='kim'
                and devices['root']['path']=='/' and not devices['root'].get('source'),'Unexpected devices')
        incus('config','device','set',name,'root','size=10GiB')
        require(metadata(name)['devices']['root']['size']=='10GiB','Root size')
        if mode=='recovery': os._exit(79)  # deliberate lost worker, stopped synthetic VM only
        incus('start',name)
        while True:
            try:
                incus('exec',name,'--','/usr/bin/test','-S','/run/dbus/system_bus_socket',timeout=8)
                break
            except RuntimeError as err:
                if time.monotonic()>deadline-15: raise err
                if select.select([sys.stdin],[],[],.5)[0]: return
        print('boot_seconds=%.2f'%(time.monotonic()-started),file=sys.stderr,flush=True)
        child = subprocess.Popen(['/usr/bin/incus','exec',name,'--mode=non-interactive','--',
            '/usr/bin/systemd-run','--quiet','--pipe','--wait','--collect','-p','DynamicUser=yes','--uid=kbmission',
            '-p','DefaultDependencies=no','-p','After=local-fs.target','-p','PrivateDevices=yes','-p','NoNewPrivileges=yes','-p','ProtectSystem=strict',
            '-p','PrivateTmp=yes','-p','ProtectHome=yes','-p','RuntimeMaxSec=60','-p','TasksMax=32',
            '/usr/bin/python3','-I','-c',GUEST],stdin=subprocess.PIPE,stdout=subprocess.PIPE,bufsize=0)
        require(select.select([child.stdout],[],[],18)[0],'No boot identity')
        boot=child.stdout.readline(40).strip()
        require(re.fullmatch(rb'[a-f0-9-]{36}',boot),'Invalid boot identity')
        for expected in [b'READY\n',b'COMPUTED\n']:
            require(select.select([child.stdout],[],[],18)[0],'Timed out waiting for '+expected.decode().strip())
            actual=child.stdout.readline(32)
            require(actual==expected,'Unexpected '+str(len(actual))+' bytes waiting for '+expected.decode().strip()+' status='+str(child.poll()))
            if mode=='warm' and expected==b'READY\n':
                sys.stdout.buffer.write(b'PARKED '+boot+b'\n')
            sys.stdout.buffer.write(expected); sys.stdout.flush()
            line=wait_input(min(deadline,time.monotonic()+(45 if mode=='warm' and expected==b'READY\n' else 25)))
            if not line: return
            if expected==b'READY\n':
                values=json.loads(line)
                require(type(values)==list and len(values)<=1000 and all(s in ('planned','in_progress','done') for s in values),'Bad data')
            else: require(line==b'RELEASE\n','Bad release')
            child.stdin.write(line); child.stdin.flush()
        out,_ = child.communicate(timeout=6)
        require(child.returncode==0 and len(out)<192,'No result')
        sys.stdout.buffer.write(out); sys.stdout.flush()
    finally:
        if child is not None and child.poll() is None:
            child.terminate()
            child.wait(timeout=8)


if __name__=='__main__':
    run(*sys.argv[1:])
