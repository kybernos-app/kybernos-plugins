"""Bounded unattended acceptance. No scheduler, no credentials on disk, no remote retries."""
import argparse
import json
import os
from pathlib import Path
import site
import subprocess
import sys
import tempfile


def stage_env(stage, home):
    # The Cloud host suite otherwise reuses any inherited DSH_HOME. Never pass
    # the operator's profile, provider settings or Beta credentials to Node.
    env = {k: os.environ[k] for k in ('PATH', 'LANG', 'TMPDIR') if k in os.environ}
    env.update(HOME=str(home), DSH_HOME=str(home/'state'), CI='1')
    # macOS Python can have aiohttp installed in its user site. Retain the
    # interpreter's dependency directory, never an ambient PYTHONPATH.
    if stage != 'cloud-host' and site.getusersitepackages() in sys.path:
        env['PYTHONPATH'] = site.getusersitepackages()
    if stage in ('native-docker', 'attachment-browser'):
        # The local Docker Desktop socket is located relative to the operator's
        # home. The web child itself receives only profiles.clean_env().
        env['HOME'] = str(Path.home())
    if stage == 'native-beta':
        for key in ('KIM_BETA_IPV4', 'KIM_BETA_SSH_DIR'):
            env[key] = os.environ[key]
    return env


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('engine',type=Path)
    parser.add_argument('server',type=Path)
    parser.add_argument('--incus-beta',action='store_true')
    parser.add_argument('--browser',action='store_true',help='Check the local Docker attachment in Chrome')
    args=parser.parse_args()
    root=Path(__file__).resolve().parents[1]
    paths=[str(p.resolve(strict=True)) for p in (args.engine,args.server)]
    py=[sys.executable,'-B']
    stages=[('unit',py+['-m','unittest','discover','-s','pilot','-p','test_*.py']),
            ('cloud-host',['node','packages/kybernos-cloud/test-cloud-host.mjs']),
            ('profiles',py+['pilot/profiles.py',*paths]),
            ('native-docker',py+['pilot/native_trial.py',*paths,'--docker'])]
    if args.browser:
        stages.append(('attachment-browser',py+['pilot/native_trial.py',*paths,'--docker','--browser']))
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
        with tempfile.TemporaryDirectory(prefix='business-stage-') as tmp:
            result=subprocess.run(cmd,cwd=root,env=stage_env(name,Path(tmp).resolve()),stdout=subprocess.DEVNULL)
        mark(name,'passed' if not result.returncode else 'failed')
        if result.returncode: return 1
    return 0


if __name__=='__main__':
    sys.exit(main())
