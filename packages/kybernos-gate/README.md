# Kybernos Gate

A sign-in page in front of a hosted DSH. One login (username + password), a signed session, and a reverse
proxy to `dsh web`. After a good password the gate also gives the browser DSH's own session cookie, so
the user signs in **once** and never meets DSH's "authentication required" page.

It is **not** a DSH bundle (no `dsh` block in `package.json`): it is a separate process with no dependency,
like [`messaging`](../messaging). Node 22.19 or later.

## Why it exists

- DSH refuses `dsh web --host 0.0.0.0` on purpose ("it would expose remote code execution to the network"),
  so a hosted DSH listens on loopback and a proxy on the same machine reaches it.
- DSH before 0.2.3 serves plugin routes **before** its own authentication (measured on 0.2.0-rc.2), and its own sign-in is a launch
  token printed in its log, which changes at every start. A hosted instance needs a real login in front of everything.

```
browser ──https──▶ your TLS proxy ──http──▶ kybernos-gate :3080 ──http──▶ dsh web 127.0.0.1:3081
                                              │ /__gate/login   sign-in page + login
                                              │ /__gate/health  200 "ok", no session needed
                                              │ /__gate/ticket  one-time link from the platform (cloud computers; both TICKET variables)
                                              │ /__gate/page/<token>  one saved page for a few minutes, no session (cloud computers; core/page-link.mjs)
                                              └ everything else needs the session cookie, then is proxied (HTTP, SSE, WebSocket)
```

Not for the Hostinger "DeepSeek Harness" VPS template: its proxy and sign-in belong to the template.

## Install on a server

You need a Linux server, a domain name, and a TLS reverse proxy. DSH runs the agent with the permissions of its
user: use a dedicated unprivileged user, never root.

```sh
# 1. Node 22.19+, pnpm and DSH (the DSH version must be inside the range of dsh-compat.json)
npm install -g @deepseek-ai/dsh@0.2.0-rc.2 pnpm

# 2. start DSH once so it creates its profile (~/.dsh), then stop it with Ctrl-C
dsh web --no-open --port 0

# 3. the Kybernos plugins
git clone https://github.com/kybernos-app/kybernos-plugins.git
cd kybernos-plugins && ./kybernos-install

# 4. DSH on loopback, told its public name (the plugins' route guards and DSH's own fence accept it)
dsh web --no-open --host 127.0.0.1 --port 3081 --trusted-host kybernos.example.com

# 5. the gate (in another terminal)
KYBERNOS_GATE_PASSWORD='a long password' KYBERNOS_GATE_TRUST_PROXY=1 \
KYBERNOS_GATE_UPSTREAM=http://127.0.0.1:3081 KYBERNOS_GATE_PORT=3080 \
node packages/kybernos-gate/bin/kybernos-gate.mjs
```

Then put the proxy in front of `127.0.0.1:3080`. With Caddy (TLS, WebSocket and `X-Forwarded-*` come by default):

```
kybernos.example.com {
  reverse_proxy 127.0.0.1:3080
}
```

To keep both running, two systemd units. Put the password in a file only the service user can read.

```ini
# /etc/systemd/system/kybernos-dsh.service
[Service]
User=kybernos
ExecStart=/usr/bin/env dsh web --no-open --host 127.0.0.1 --port 3081 --trusted-host kybernos.example.com
Restart=always

# /etc/systemd/system/kybernos-gate.service
[Service]
User=kybernos
EnvironmentFile=/etc/kybernos/gate.env        # chmod 600, owned by the service user
ExecStart=/usr/bin/node /home/kybernos/kybernos-plugins/packages/kybernos-gate/bin/kybernos-gate.mjs
Restart=always

# /etc/kybernos/gate.env
KYBERNOS_GATE_PASSWORD_HASH=scrypt$...        # make one with: echo 'a long password' | node .../kybernos-gate.mjs hash
KYBERNOS_GATE_UPSTREAM=http://127.0.0.1:3081
KYBERNOS_GATE_TRUST_PROXY=1
```

A hash keeps the clear password off the disk. In a `.env` file, write the verifier between single quotes (it contains `$`).

## Install with Docker

[`docker/Dockerfile`](docker/Dockerfile) builds one image with DSH, the plugins (installed by `kybernos-install`) and the gate.
[`docker/docker-compose.yml`](docker/docker-compose.yml) is the ready-made setup.

```sh
cd packages/kybernos-gate/docker
printf 'KYBERNOS_GATE_PASSWORD=%s\nKYBERNOS_PUBLIC_HOST=kybernos.example.com\n' 'a long password' > .env   # do not commit it
docker compose up -d --build        # the image clones the plugins repository at build time: build argument KB_REF picks a release tag or main
```

The container listens on `127.0.0.1:3080` only: put your TLS proxy in front of it (Caddy, Traefik, nginx, or Coolify's own).
`~/.dsh` is a volume: it holds the profile, the settings and the sessions; an empty volume is seeded from the image.
The container refuses to start without `KYBERNOS_GATE_PASSWORD` or `KYBERNOS_GATE_PASSWORD_HASH` (unless both ticket variables are set).

The plugins are installed in `/opt/kybernos-plugins`, out of the home folder, so they do not show up in DSH's folder picker.
The agent works in `~/workspace` (`KYBERNOS_WORKSPACE` changes it): it is created at start and offered as the first workspace, so
the first screen is the chat. Both only happen while DSH has no workspace yet; an existing one is never touched.

Coolify: create a Docker Compose or Dockerfile application from the same files, set the two variables above, expose port 3080
and let Coolify's proxy carry the domain and the TLS certificate. Do **not** also turn on its basic authentication: the gate replaces it.

### Which version to install, and how to update

- **`KB_REF` is what the image installs.** For a server other people rely on, use a **release tag** (for example `v1.0.0-beta.6`):
  the same tag always builds the same code. `main` (the default) is the last release; it moves only when a release is cut.
  **Never `dev`** (the integration branch: it changes every day and is not a release) and never a work branch.
- **The code is fixed when the image is built.** The repository is cloned during `docker build` and nothing in the container
  fetches anything afterwards: restarting the container, or redeploying with the build cache, runs the same code and shows the same
  version.
- **To update**, change `KB_REF` to the new tag and rebuild **without the cache**: `docker compose build --no-cache && docker compose up -d`.
  On Coolify, set `KB_REF` as a build variable and redeploy without the build cache (a plain restart or redeploy keeps the old clone).
  Keep the `~/.dsh` volume: it holds the profile, the settings and the sessions.
- **An existing volume keeps its profile**: it is seeded from the image only while it is empty, so after an update run
  `cd /opt/kybernos-plugins && ./kybernos-install` in the container (`--dry` shows what it would change) to link the bundles the
  new release adds.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `KYBERNOS_GATE_PASSWORD` | none | The password (8 characters at least). One of the two password variables is required, unless the two ticket variables below are set. |
| `KYBERNOS_GATE_PASSWORD_HASH` | none | A scrypt verifier (`kybernos-gate hash`). Wins over the plain password. |
| `KYBERNOS_GATE_USER` | `kybernos` | The username. |
| `KYBERNOS_GATE_TICKET_URL` | none | The way into a cloud computer: the platform address the gate asks, once, whether a one-time link `/__gate/ticket?t=…` is good, before it signs the browser in. https (http for a loopback address). Set it with the token below, or set neither. |
| `KYBERNOS_GATE_TICKET_TOKEN` | none | The computer's own token, sent to the platform with that question. |
| `KYBERNOS_GATE_HOST` / `_PORT` | `127.0.0.1` / `3080` | Where the gate listens. The Docker image sets `0.0.0.0`. |
| `KYBERNOS_GATE_UPSTREAM` | `http://127.0.0.1:3081` | Where `dsh web` listens (http only). |
| `KYBERNOS_GATE_TRUST_PROXY` | off | `1` when a proxy you control is in front: the client address is then the **last** `X-Forwarded-For` entry, `X-Forwarded-Proto: https` sets the `Secure` flag, `X-Forwarded-Host` is the public host. Never set it when the gate is reachable without that proxy: a client could then forge its address and dodge the attempt limit. |
| `KYBERNOS_GATE_SESSION_DAYS` | `30` | Session length (1 to 365). |
| `KYBERNOS_GATE_SECRET` | a file | Secret that signs the session cookie (32 characters at least). Without it the gate creates `<DSH_HOME>/kybernos/gate-secret` (mode 600), so sessions survive a restart. |
| `KYBERNOS_GATE_DSH_SIGNIN` | on | `0` to stop the gate from handing over DSH's cookie (you would then meet DSH's own sign-in page). |
| `DSH_HOME` | `~/.dsh` | Where DSH keeps its data; the gate reads DSH's session secret from `<DSH_HOME>/.credentials.yaml`. |

## What it does and does not protect

- **Login:** the password is checked with scrypt in constant time; the username and the password are both always checked, and
  the answer never says which one was wrong. Five failures lock the client for 45 s, each next lock twice as long (15 min at most);
  a flood from many addresses locks everyone for a minute; one guess at a time per client. The page's script posts JSON; the form
  also works without it (urlencoded post to the form's action, which carries `next`): `303` to `next` with the same cookies on
  success, the sign-in page again with the reason on failure (the page keeps `Referrer-Policy: same-origin`, otherwise browsers
  post `Origin: null`). The "starting" page also refreshes by itself with a `<meta>` tag.
- **Session:** a signed cookie (`HttpOnly`, `SameSite=Strict`, `Secure` behind HTTPS), 30 days. The login and logout routes accept
  only a request whose `Origin` is the gate's own public host. The sign-in page carries a strict Content-Security-Policy.
- **Sibling hosts:** on a domain that is on no Public Suffix List, a browser treats `a.kybernos.dev` and `b.kybernos.dev` as the
  same site, so `SameSite=Strict` still sends the session cookie with a request one of them makes to the other. Behind a session,
  every request that is not `GET`, `HEAD` or `OPTIONS`, and every WebSocket upgrade, is refused (`403`, `{"error":"origin"}` or a
  closed socket) when `Sec-Fetch-Site` is `same-site` or `cross-site`, or `Origin` is present and is not the gate's own public host
  (`null` included). A client that sends neither header is not a browser and is let through. Reads stay open: the browser does
  not let the other host see the answer.
- **Who is there:** on a cloud computer several people may open one DSH, whose own cookie names nobody. A request that changes something is forwarded with `x-kybernos-person`: the person's id and the time, signed
  with DSH's session secret, so the journal of the tables can name them. One sent by a browser is always dropped, and an application on `appsHost` is never told.
- **Cookie name:** over HTTPS the session cookie is `__Host-kybernos_gate`, and a cookie named `kybernos_gate` is ignored there
  (it is the name for plain-HTTP local use only). Why: when several gates share one registrable domain that is not on the Public
  Suffix List (`a.kybernos.dev`, `b.kybernos.dev`), code on one host could set `kybernos_gate` with `Domain=kybernos.dev` for all of
  them; a `__Host-` cookie must be `Secure`, `Path=/` and without `Domain`, so only the host itself can set it. A session of the old
  name is asked to sign in again, and that sign-in deletes the old cookie. DSH's own cookie keeps the engine's name (`dsh-auth-…`):
  it cannot be forged by a sibling, but it cannot be prefixed without an engine patch either.
- **Everything else is behind it:** the page, its assets, `/api`, and the plugin routes (the ones an engine serves before its own authentication included).
- **Single sign-in:** DSH's cookie is signed with the secret DSH keeps in `<DSH_HOME>/.credentials.yaml`. The gate must run as
  the same user (or be able to read that file), and it only hands the cookie over after a good password.
- **Not covered:** DSH's WebSocket for paired remote devices (its "gateway", off by default) is authenticated by pairing, not by
  this cookie, so it is not reachable through the gate. There is one account and no second factor. The gate speaks plain HTTP:
  terminate TLS in front of it, otherwise the password crosses the network in clear.

## Tests

```sh
cd packages/kybernos-gate && node --test test/*.test.mjs                       # unit + integration against a fake DSH, about a second
node scripts/check-gate-live.mjs --dsh-port 3097 --dsh-home <HOME>/.dsh        # a REAL dsh web (isolated sandbox, never :3080)
```

The live check proves that the real engine accepts the cookie the gate mints (the page, its assets and `/api` answer like a
direct signed-in call), and that without the gate's cookie nothing reaches DSH.
