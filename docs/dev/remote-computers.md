# Remote computers: set up the server, hand out keys, know the limits

For the person who installs the servers of a company that uses Kybernos. The plugin is `packages/kybernos-remote-computers`; this page is about the other side.

> **Status (2026-12-19).** Written from the public documentation and source of OpenSandbox 1.3.1 and E2B. Tried for real on OpenSandbox 1.3.1 in Docker mode, on a rented machine with an NVIDIA L4, reached through an SSH tunnel,
> and on E2B online (`scripts/check-remote-computers-server.mjs`). Not tried for real: Kubernetes, E2B on your own servers, a server reached directly over a network.
> With a real model (DeepSeek V4.1 Flash) and a simulated server: it sends the file, calculates there, brings the result back, waits for a 3-minute task, stays on the computer when no server is chosen, and asks before working on the computer when the server does not answer.
> Golden source: K.122 to K.142 (K.135 to K.139 need a rented machine, a key or a company network).
> Follow the projects' own documentation where it differs.

## Which one

| You need | Take |
|---|---|
| A GPU, or a chosen amount of memory per task | OpenSandbox |
| Computers that sleep and keep their files | E2B on your servers |
| No server to run | E2B online, with a key from e2b.dev (the work then leaves your network) |

Already a Kybernos customer? A Cloud Computer can be upgraded, and Cloud GPU covers one-off GPU jobs. Nothing on this page is needed for them.

## What « 100 % open source » covers

Kybernos's open core, this plugin, OpenSandbox and self-hosted E2B are open source, and the tasks and their files stay on your machines. Two things are separate:

- **The model.** The chat still goes to the model provider you chose. For nothing to leave, connect a model that runs on your servers as well (Settings › AI Providers and Models).
- **Paid Kybernos modules** are not open source. This path does not use them.

## OpenSandbox

One Linux machine with Docker is enough to start; for a GPU, add NVIDIA's driver and container toolkit.

```bash
uvx opensandbox-server@1.3.1 init-config ~/.sandbox.toml --example docker
```

```bash
uvx opensandbox-server@1.3.1
```

In `~/.sandbox.toml`, three lines matter:

- `api_key`: set it before anyone can reach the port.
- `host`: `127.0.0.1` at first, so nobody else reaches the server. Put the machine's address on the private network.
- `publish_host` (under `[docker]`): set it to `127.0.0.1`. Otherwise every computer opens ports of its own (40000 to 60000) on all the machine's networks. Kybernos goes through port 8080.

The first start with a new image takes the time of its download. In Kybernos, the address is `http://<machine>:8080` and the image is any Docker image with the tools the tasks
need (`python:3.12` unless you say otherwise; for CUDA, one that has it).

### Keep it on a private network

Put the server behind your VPN or internal network, never on the open internet. In Docker mode:

- there is **one key for everybody**, and whoever has it can reach every computer, not only their own;
- the address that leads to a computer through the server (`/sandboxes/{id}/proxy/{port}`) asks for **no key at all**.

That suits a small team that trusts one another. For more, use Kubernetes.

### One key per person (Kubernetes)

On Kubernetes (k3s, a light one, is expected to do; not tried here), OpenSandbox reads a `tenants.toml`, with one entry per person:

```toml
[[tenants]]
name = "alice"
namespace = "sandbox-alice"
api_keys = ["<a long random key>"]
```

- **Give a key**: add the entry, send the key to that person only, by your password manager. The file is read again within seconds.
- **Change a key**: add the new one beside the old one, let the person type it in Kybernos, then remove the old one.
- **Remove someone**: delete the entry.
- **Limit what a person may use**: a `ResourceQuota` (CPU, memory, GPU) on their namespace.

A random key: `openssl rand -hex 32`. Kybernos does not create, send or list these keys: your server is the only authority.

## E2B on your servers

E2B publishes a setup for one Linux machine (Docker Compose), Kubernetes and Terraform. The plugin needs two ports:

| Port | What | In Kybernos |
|---|---|---|
| 3000 | the API | the address, `http://<machine>:3000` |
| 3002 | the computers | found by itself; otherwise « Address of the computers » |

Close every other port of that setup with a firewall, **above all 5008, which controls the machine and asks for no key**. The API key is created during the installation. E2B has no GPU.

## E2B online: mind the size

The standard computer is small: 2 CPU and 0.5 GB of memory on the account tried. That account was also refused another size at the start (« Resizable templates are not enabled for your team »).
For heavier work, make an E2B template with the CPU and the memory you need (within the limits of your E2B plan) and give its name in « More settings › E2B template », CPU and memory left empty.
That last step is not tried here.

## What to know before relying on it

- A computer without activity stops after 10 minutes unless set otherwise. On OpenSandbox its files go with it.
- « Runs on without Kybernos » is how long a task may go on while the person's computer is off (4 hours by default; 1 hour on E2B online, the most its free plan allows).
- The choice in the chat's menu applies to every chat of that Kybernos.
- Deleting a server in Kybernos while it is off cannot stop its computers; they end by themselves after the delay above.

## Check a real server

Without the app: `node scripts/check-remote-computers-server.mjs --address http://<machine>:8080 --key-file <file> --gpu 1`. In the app:

1. **Connect a server**: the address and the key are right.
2. **Try it**: a computer starts, the network lets Kybernos reach it, and the CPU, memory and GPU are shown.
3. In a chat, choose the server and ask for `nvidia-smi`, then for a file made there.
