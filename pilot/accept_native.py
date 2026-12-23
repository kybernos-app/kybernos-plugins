"""Bounded unattended acceptance. No scheduler, no credentials on disk, no remote retries."""
import argparse
import json
import os
from pathlib import Path
import site
import subprocess
import sys
import tempfile

from beta_target import inventory, resolve_alias


def stage_env(stage, home, beta=None):
    # The Cloud host suite otherwise reuses any inherited DSH_HOME. Never pass
    # the operator's profile, provider settings or Beta credentials to Node.
    env = {k: os.environ[k] for k in ('PATH', 'LANG', 'TMPDIR') if k in os.environ}
    env.update(HOME=str(home), DSH_HOME=str(home/'state'), CI='1')
    # macOS Python can have aiohttp installed in its user site. Retain the
    # interpreter's dependency directory, never an ambient PYTHONPATH.
    if stage != 'cloud-host' and site.getusersitepackages() in sys.path:
        env['PYTHONPATH'] = site.getusersitepackages()
    if stage in ('native-docker', 'attachment-browser', 'chat-transport', 'chat-contract'):
        # The local Docker Desktop socket is located relative to the operator's
        # home. The web child itself receives only profiles.clean_env().
        env['HOME'] = str(Path.home())
    if stage == 'native-beta':
        for key in ('KIM_BETA_IPV4', 'KIM_BETA_SSH_DIR'):
            env[key] = (os.environ if beta is None else beta)[key]
    return env


def beta_settings(alias):
    keys = ('KIM_BETA_IPV4','KIM_BETA_SSH_DIR')
    if alias:
        if any(key in os.environ for key in keys):
            raise RuntimeError('Do not mix the Beta alias with environment settings')
        return resolve_alias(Path.home()/'.ssh')
    if not all(os.getenv(key) for key in keys):
        raise RuntimeError('Beta requires the dedicated test environment')
    return {key:os.environ[key] for key in keys}


def run_beta(settings, launch):
    before=inventory(settings)
    print('Beta identity and clean inventory verified',flush=True)
    try:
        return launch()
    finally:
        if inventory(settings)!=before:
            raise RuntimeError('Beta inventory changed; operator reconciliation required')
        print('Independent Beta instance and volume inventory restored',flush=True)


def main():
    parser=argparse.ArgumentParser(allow_abbrev=False)
    parser.add_argument('engine',type=Path)
    parser.add_argument('server',type=Path)
    remote=parser.add_mutually_exclusive_group()
    remote.add_argument('--incus-beta',action='store_true')
    remote.add_argument('--incus-beta-alias',action='store_true',
                        help='One authorized Beta trial using only the dedicated kim-beta alias')
    parser.add_argument('--browser',action='store_true',help='Check the local Docker attachment in Chrome')
    parser.add_argument('--chat-transport',action='store_true',help='Check Business login and local scripted API transport in Chrome, not live inference')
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
    if args.chat_transport:
        stages.append(('business-login',py+['pilot/test_signin.py',paths[1]]))
        stages.append(('device-contract',py+['pilot/device_contract.py',paths[1]]))
        stages.append(('fleet-contract',['node','pilot/auth/start.mjs',paths[1],'--fleet-contract']))
        stages.append(('chat-transport',py+['pilot/chat_browser.py',*paths,'--offline-transport']))
        stages.append(('chat-contract',py+['pilot/test_dev_chat.py',*paths,'--offline-contract']))
    beta=None
    if args.incus_beta or args.incus_beta_alias:
        try:
            beta=beta_settings(args.incus_beta_alias)
        except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as error:
            parser.error(str(error) if type(error) is RuntimeError else 'Invalid Beta profile or trust file')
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
            env=stage_env(name,Path(tmp).resolve(),beta)
            def launch():
                return subprocess.run(cmd,cwd=root,env=env,stdout=subprocess.DEVNULL)
            try:
                result=run_beta(beta,launch) if name=='native-beta' else launch()
            except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as error:
                mark(name,'failed')
                print(str(error) if type(error) is RuntimeError else 'Stage unavailable; verify cleanup before retry',file=sys.stderr)
                return 1
        mark(name,'passed' if not result.returncode else 'failed')
        if result.returncode: return 1
    return 0


if __name__=='__main__':
    sys.exit(main())
