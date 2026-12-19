# Remote computers

Some work needs more memory than a laptop has, or a GPU. This plugin sends it to a server of the person's company and brings the result back as files. It speaks two
open source systems and needs nothing from Kybernos: no account, no gateway of ours.

| Server | Where it runs | GPU | When idle |
|---|---|---|---|
| [OpenSandbox](https://github.com/opensandbox-group/OpenSandbox) (Apache-2.0) | the company's machines | yes | the computer is stopped, its files are gone |
| [E2B, self-hosted](https://github.com/e2b-dev/E2B) (Apache-2.0) | the company's machines | no | the computer sleeps, its files are kept |
| E2B online (e2b.dev) | E2B's cloud, with the person's own key | no | the computer sleeps, its files are kept |

Setting up the server, giving one key per person, and the limits to know: [`docs/dev/remote-computers.md`](../../docs/dev/remote-computers.md).

## Use

1. Settings › **Remote computers** › **Connect a server**: an address and a key. Nothing is kept unless the server answers with this key. **Try it** starts a computer, reads what it is
   made of and stops it.
2. In a chat, choose the server in the menu under the message box. That choice is the consent: no tool names a server, so a model cannot pick one.
3. Ask for the task. The agent has `computer_exec`, `computer_write`, `computer_read`, `computer_list` and `computer_stop`; results land in `remote/` in the chat's folder.

The menu exists only while a server is connected. The tools come with the plugin and do nothing until a server is chosen.

## How it behaves

- **One computer per chat**, started by the first command, four at most on one Kybernos. A sub-agent works on its chat's computer.
- **A command is a task** that runs by itself on the computer. It goes on when the network drops or Kybernos closes, for the hours set in « Runs on without Kybernos ». A command
  whose start could not be confirmed is never started a second time.
- **Files** go both ways, any kind, 20 at a time, 2 GB each. Only files of the chat's folder leave, never what looks like a secret, never through a link that points outside.
  Nothing is written over on the way back.
- **Keys** are in DSH's credentials, never in this plugin's file, a log or an answer. A key goes to the address it was given for: change the address and the page asks for it again.
  Redirects are refused. OpenSandbox's key is never sent to a computer.
- **Approvals**: in Kaby's own chat each command is asked, as for every tool that acts elsewhere; in any chat that has read the web too (`kybernos-cloud/untrusted-turn.mjs`).

Stored: `<DSH home>/kybernos/remote-computers.json` (servers without keys, running computers, two counters: tasks and files).

`plugin.json` declares `net:` for E2B online and this machine. The other addresses are the ones the person types; the permission vocabulary has no word for that.

## Tried

`npm test` plays both systems over HTTP from their public specifications (`test/fake-servers.mjs`); the commands really run, in a temporary folder. **No real E2B or OpenSandbox
server, and no real GPU, has been used yet.**
