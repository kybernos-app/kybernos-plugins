# The image of a cloud computer (ADR 0052 § 9, in the server repository): the hosted Kybernos image of packages/kybernos-gate/docker
# (DSH, the plugins at a release tag, the gate in front of DSH) with what a computer adds: the volume's owner, an outbound policy it
# holds itself, the model route rendered from its environment, the gate opened by the platform's link, and a reporter.
#
# The context is the repository root (the gate's code is taken from the checkout, not from the tag the base was cloned at):
#
#   docker buildx build --platform linux/amd64 -t kybernos-computer-base:<tag> \
#     --build-arg DSH_VER=0.2.1-alpha.2 --build-arg KB_REF=v1.0.0-beta.8 packages/kybernos-gate/docker
#   docker buildx build --platform linux/amd64 -t kybernos-computer:<tag> -f services/computer-image/Dockerfile \
#     --build-arg BASE=kybernos-computer-base:<tag> --build-arg VERSION=<tag> .
#
# Fly runs amd64: build for it (Apple Silicon builds arm64 by default, which Fly cannot run).
#
# What the platform gives the machine (nothing else, and never a connector's credential):
#   KYBERNOS_API, KYBERNOS_COMPUTER_ID, KYBERNOS_COMPUTER_TOKEN   its server, its id and its restricted token
#   KYBERNOS_PUBLIC_HOST                                         its own host name, for DSH's fence and the plugins' guards
#   KYBERNOS_EGRESS_MODE, KYBERNOS_EGRESS_ALLOW                  the outbound policy, held by egress.sh (nftables)
#   KYBERNOS_COMPUTER_MODEL                                      the model it starts its sessions on (default `auto`)
# A machine made AHEAD of need (a pool slot) is given KYBERNOS_API, KYBERNOS_PUBLIC_HOST, the egress mode and KYBERNOS_POOL_TOKEN instead of the three identity variables; its identity
# arrives at the claim and lands on the volume (computer-identity.mjs). Nothing of a person is on it before that.
# The volume is mounted at /data: the DSH profile (/data/dsh) and the agent's workspace (/data/work) are on it, so that a restart, a
# cold start and a wake keep sessions, memory, skills and automations.
ARG BASE=kybernos-computer-base:latest

# A person's own WhatsApp number (server ADR 0082, decision of 2026-12-04) runs on their cloud computer: the server's `services/whatsapp-bridge`, at the commit pinned in
# services/computer-image/whatsapp-bridge.pin.json, given as the build context `whatsapp-bridge` (made by fetch-whatsapp-bridge.sh, which checks the pinned tree):
#   docker buildx build ... --build-context whatsapp-bridge=<folder> -f services/computer-image/Dockerfile .
# Its code is the server repository's and one of its dependencies (libsignal) is GPL-3.0: it is never in this repository, only in the image. Without the context the stage
# is empty and the image carries no bridge (the supervisor, whatsapp-own.mjs, then says so and stays idle; a link of the person's own number cannot run there).
FROM scratch AS whatsapp-bridge

FROM ${BASE} AS whatsapp-bridge-install
USER root
COPY services/computer-image/whatsapp-bridge.pin.json /tmp/whatsapp-bridge.pin.json
# Exactly the bridge's lockfile, no development tree, no install script (its .npmrc says so too; legacy-peer-deps keeps the LGPL sharp binary out). A folder made from
# another commit than the pin is refused.
RUN --mount=type=bind,from=whatsapp-bridge,target=/src \
    mkdir -p /opt/kybernos-whatsapp-bridge \
    && if [ -f /src/package.json ]; then \
      want=$(node -e 'console.log(JSON.parse(require("fs").readFileSync("/tmp/whatsapp-bridge.pin.json","utf8")).commit)') \
      && got=$(cat /src/.kybernos-pin 2>/dev/null || true) \
      && { [ "$got" = "$want" ] || { echo "the whatsapp-bridge context is $got, the pin is $want: make it with fetch-whatsapp-bridge.sh"; exit 1; }; } \
      && cp -a /src/package.json /src/package-lock.json /src/.npmrc /src/src /opt/kybernos-whatsapp-bridge/ \
      && cd /opt/kybernos-whatsapp-bridge \
      && npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
      && test -f node_modules/@whiskeysockets/baileys/package.json \
      && printf '%s\n' "$want" > PINNED_COMMIT \
      && echo "whatsapp bridge $want installed"; \
    else echo "no whatsapp-bridge context: the image carries no own-number WhatsApp bridge"; fi

FROM ${BASE}

USER root
ARG VERSION=dev
ENV KYBERNOS_IMAGE_VERSION=${VERSION}

RUN apt-get update && apt-get install -y --no-install-recommends nftables \
    && rm -rf /var/lib/apt/lists/*

# Kaby's browser and screen (step 5, 2026-12-11; screen.mjs starts them only while the platform allows them): a virtual screen with a small window manager, Chromium (the browser
# Kaby drives through Playwright MCP) and Firefox (on the screen, through the desktop driver), the fonts pages need, and what the desktop driver reads the screen with (XInput,
# XTest, the accessibility bus). About 450 MB more in the image.
RUN apt-get update && apt-get install -y --no-install-recommends \
      xvfb x11-utils openbox dbus dbus-x11 at-spi2-core libxi6 libxtst6 \
      chromium firefox-esr fonts-liberation fonts-dejavu-core fonts-noto-color-emoji ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /tmp/.X11-unix && chmod 1777 /tmp/.X11-unix
# An address opened on the screen goes to Firefox: Debian's default was Chromium, which does not start here without its sandbox, so every address the desktop driver opened failed
# (seen on a real computer, 2026-12-19).
RUN mkdir -p /etc/xdg && printf '[Default Applications]\n%s\n' "$(for t in x-scheme-handler/http x-scheme-handler/https text/html application/xhtml+xml; do echo "$t=firefox-esr.desktop"; done)" > /etc/xdg/mimeapps.list \
    && test -f /usr/share/applications/firefox-esr.desktop

# The `docker` and `docker compose` commands (Apache-2.0), for the applications the person asks Kaby to install. Only the client: the Docker they talk to is the machine's, named by
# DOCKER_HOST, where there is one (a KIM host's computer: `golden/kybernos-apps.service` in the server repository). Elsewhere the command says that there is none.
COPY --from=docker:29.1-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker:29.1-cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose

# The desktop driver (Cua Driver, MIT): the Linux release pinned in cua-driver.pin.json, checked against its SHA-256 before it is unpacked. Owned by root, run by `node`.
ARG TARGETARCH
COPY services/computer-image/cua-driver.pin.json /tmp/cua-driver.pin.json
RUN arch="${TARGETARCH:-$(dpkg --print-architecture)}" \
    && name=$(node -e 'const p=require("/tmp/cua-driver.pin.json");const a=p.assets[process.argv[1]];if(!a)process.exit(1);console.log(a.name)' "$arch") \
    && sum=$(node -e 'console.log(require("/tmp/cua-driver.pin.json").assets[process.argv[1]].sha256)' "$arch") \
    && tag=$(node -e 'console.log(require("/tmp/cua-driver.pin.json").tag)') \
    && curl -fsSL -o /tmp/cua.tgz "https://github.com/trycua/cua/releases/download/$tag/$name" \
    && echo "$sum  /tmp/cua.tgz" | sha256sum -c - \
    && mkdir -p /opt/cua-driver && tar -xzf /tmp/cua.tgz -C /opt/cua-driver \
    && ln -sf /opt/cua-driver/cua-driver /usr/local/bin/cua-driver \
    && rm -f /tmp/cua.tgz /tmp/cua-driver.pin.json \
    && cua-driver --version

# The engine's browser and computer-use packages, at the engine's own version, in a folder of their own (an install in the profile itself would rebuild its node_modules and drop
# the plugins' links: measured). screen.mjs links them into the profile's node_modules, a profile seeded before this image included.
RUN mkdir -p /opt/kybernos-screen && cd /opt/kybernos-screen && v=$(/home/node/.npm-global/bin/dsh --version) \
    && printf '{"name":"kybernos-screen","private":true}\n' > package.json \
    && npm install --ignore-scripts --no-audit --no-fund "@deepseek-ai/dsh-browser-use@$v" "@deepseek-ai/dsh-experimental-browser-use-playwright-mcp@$v" \
         "@deepseek-ai/dsh-computer-use@$v" "@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp@$v" \
    && test -d node_modules/@deepseek-ai/dsh-experimental-browser-use-playwright-mcp
# One copy of what the engine has too (share-engine.mjs says what two cost: one chat only on the whole computer). The build fails when a version differs.
COPY services/computer-image/share-engine.mjs /tmp/share-engine.mjs
RUN node /tmp/share-engine.mjs /opt/kybernos-screen/node_modules "$(readlink -f /home/node/.npm-global/bin/dsh | sed 's#/@deepseek-ai/.*##')" && rm /tmp/share-engine.mjs

# The gate of THIS checkout: it knows the platform's link (the base's own copy was cloned at a release tag that does not).
COPY packages/kybernos-gate/ /opt/kybernos-plugins/packages/kybernos-gate/

# The cloud plugin of THIS checkout too, the whole folder: its index.js imports sibling files that the release the base was cloned at does not have
# (kyby.mjs, kyby-native.mjs, team-folder.mjs...), so the index alone cannot load ("kybernos-cloud: failed to import", every turn answered "dsh_failed";
# measured on dev with image p13). It fills a computer's account (e-mail) from the server and tells the page it is on a computer. The page bundle
# of kybernos-plugin is patched, not replaced (it differs by hundreds of lines): see patch-console.mjs, which fails the build when its anchors are not found.
COPY packages/kybernos-cloud/ /opt/kybernos-plugins/packages/kybernos-cloud/
# Keep the native generator, editor and director on the same revision. Refuse
# an image without the decoder, H.264/AAC encoders or a loadable Studio host.
COPY packages/kybernos-studio/ /opt/kybernos-plugins/packages/kybernos-studio/
COPY services/computer-image/profile-bundles.mjs /tmp/profile-bundles.mjs
RUN ffmpeg -hide_banner -loglevel error -f lavfi -i color=s=32x32:r=24 -f lavfi -i anullsrc -t 0.125 -c:v libx264 -c:a aac -f mp4 /tmp/studio-probe.mp4 \
    && ffmpeg -loglevel error -xerror -i /tmp/studio-probe.mp4 -map 0:v -map 0:a -f null - \
    && node /tmp/profile-bundles.mjs --seed-studio \
    && rm /tmp/profile-bundles.mjs /tmp/studio-probe.mp4
COPY services/computer-image/patch-console.mjs /tmp/patch-console.mjs
RUN node /tmp/patch-console.mjs /opt/kybernos-plugins/packages/kybernos-plugin/client.js && rm /tmp/patch-console.mjs

# Nobody is at an unattended computer's approval prompt. DSH's default permission preset asks for a command's approval, so a run that
# needs a tool (a script for an arithmetic, a file write) waits for ever: measured, a one-minute task still open after ten minutes. The
# machine is the boundary (ADR 0052 § 11: assume model-written code is hostile; the VM, not DSH's file jail, is what holds it), so fresh
# sessions start on the preset that never asks. The asking presets stay in the table; an automation that wants a person's OK is the
# approval inbox's job (ADR 0052 § 15), not a prompt nobody sees.
# DSH 0.2.1-rc.2 starts the file with `[]` (an empty list); items appended after it make it invalid YAML and DSH stops at boot. Older engines wrote nothing there: the line goes first.
RUN sed -i '/^\[\]$/d' /opt/dsh-seed/profiles/web/cordis.patch.yml && cat >> /opt/dsh-seed/profiles/web/cordis.patch.yml <<'YAML'
- id: permission
  name: "@deepseek-ai/dsh-permission-presets"
  config:
    presets:
      workspace-write:
        sandbox: workspace-write
        approval: ask
      danger-full-access:
        sandbox: danger-full-access
        approval: never
    defaultPreset: danger-full-access
YAML

COPY services/computer-image/entrypoint.sh /usr/local/bin/kybernos-computer-entrypoint
COPY services/computer-image/pilot-volume.mjs /usr/local/lib/kybernos-computer/pilot-volume.mjs
# The own-number WhatsApp bridge (empty without the build context above), owned by root: the agent, which runs as `node`, can read it and cannot change it.
COPY --from=whatsapp-bridge-install /opt/kybernos-whatsapp-bridge /opt/kybernos-whatsapp-bridge
# post-claim.sh, pool-hold.sh, claimer.mjs, identity.mjs and computer-identity.mjs are the pool's (a computer made ahead of need and handed to a person later: see docs/dev/computers.md).
COPY services/computer-image/egress.sh services/computer-image/render-profile.sh services/computer-image/apps-note.mjs services/computer-image/profile-action.sh services/computer-image/post-claim.sh services/computer-image/pool-hold.sh services/computer-image/reporter.mjs services/computer-image/runner.mjs services/computer-image/claimer.mjs services/computer-image/identity.mjs services/computer-image/computer-identity.mjs services/computer-image/kyby-identity.mjs services/computer-image/mission-files.mjs services/computer-image/team-pack.mjs services/computer-image/link-account.mjs services/computer-image/boot-settings.mjs services/computer-image/whatsapp-own.mjs services/computer-image/loopback-listen.mjs services/computer-image/profile-bundles.mjs services/computer-image/screen.mjs /usr/local/lib/kybernos-computer/
RUN chmod 0755 /usr/local/bin/kybernos-computer-entrypoint /usr/local/lib/kybernos-computer/egress.sh /usr/local/lib/kybernos-computer/render-profile.sh /usr/local/lib/kybernos-computer/profile-action.sh /usr/local/lib/kybernos-computer/post-claim.sh /usr/local/lib/kybernos-computer/pool-hold.sh
ENTRYPOINT ["/usr/local/bin/kybernos-computer-entrypoint"]
CMD []
