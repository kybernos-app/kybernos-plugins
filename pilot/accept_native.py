"""Bounded unattended acceptance. No scheduler, no credentials on disk, no remote retries."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('engine',type=Path)
    parser.add_argument('server',type=Path)
    parser.add_argument('--incus-beta',action='store_true')
    args=parser.parse_args()
    root=Path(__file__).resolve().parents[1]
    paths=[str(p.resolve(strict=True)) for p in (args.engine,args.server)]
    py=[sys.executable,'-B']
    stages=[('unit',py+['-m','unittest','discover','-s','pilot','-p','test_*.py']),
            ('cloud-host',['node','packages/kybernos-cloud/test-cloud-host.mjs']),
            ('profiles',py+['pilot/profiles.py',*paths]),
            ('native-docker',py+['pilot/native_trial.py',*paths,'--docker'])]
    if args.incus_beta:
        if not all(os.getenv(k) for k in ('KIM_BETA_IPV4','KIM_BETA_SSH_DIR')):
            parser.error('Beta requires the dedicated test environment')
        stages.append(('native-beta',py+['pilot/native_trial.py',*paths,'--incus-beta']))
    progress=Path(tempfile.mkdtemp(prefix='business-accept-'))/'progress.json'
    print('Progress:',progress,flush=True)
    status={name:'pending' for name,_ in stages}
    def mark(name,state):
        status[name]=state
        tmp=progress.with_suffix('.tmp')
        tmp.write_text(json.dumps(status,indent=2)+'\n')
        tmp.replace(progress)
        print(name,state,flush=True)
    for name,cmd in stages:
        mark(name,'running')
        result=subprocess.run(cmd,cwd=root,stdout=subprocess.DEVNULL)
        mark(name,'passed' if not result.returncode else 'failed')
        if result.returncode: return 1
    return 0


if __name__=='__main__':
    sys.exit(main())
