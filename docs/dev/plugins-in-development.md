# Plugins in development

A plugin that is not ready for users is **switched off in the code**, and shown in Kybernos Suite as a locked « Experimental » card so that it is not forgotten. A user cannot switch it on; a developer can, by name. Once it is tested, it is switched on for everyone. Nothing is asked of a server: this is not a licence and not a protection (the code is in the repository), it keeps unfinished work out of people's way.

**Asked to switch one back on?** Go to [Switching one on](#switching-one-on-developers).

## In development today

| What | Name | Kind |
|---|---|---|
| Auto Routing | `kybernos-auto` | satellite |
| Knowledge Base | `kybernos-knowledge` | satellite |
| Widget | `kybernos-pulse` | satellite |
| Studio | `kybernos-studio` | satellite |
| More themes | `templates` | switch of the core |

Change this table in the same commit as the manifest (`scripts/test-in-development.mjs` checks the names).

## The state

- A satellite: `"defaut": "developpement"` in `docs/beta/satellites.json`, `"default": "off"` in its `plugin.json`, then `node scripts/build-catalog.mjs`. The base (`socle`) cannot be in development.
- A part of the core bundle (no bundle of its own): `"defaut": "developpement"` in `packages/kybernos-plugin/features.json`, with a `carte` (title, glyph, family, promise in French and English) for the Suite, then `node scripts/build-catalog.mjs`. The host answers `GET /kybernos/features`; the page draws nothing of that part before it has, and the part's routes answer 404 when it is off.

It is not `"inactif"`: an `inactif` satellite is off by default but anyone can switch it on in Settings › Kybernos Suite.

While something is in development:

- a fresh install, an update, `satellites --tout` and a missing activation file leave it off;
- an activation file that already lists it does not count: the next update takes it out of the profile;
- Settings › Kybernos Suite shows it at the end of the list: a faded card marked « Experimental », « In development: a developer can switch it on », a switch that does not move, no install button, counted neither as installed nor as available and never in Featured. The host refuses to switch it on or install it (403 `in-development`);
- the signed release published from this copy does not list it (older copies would offer it for install), so each copy adds its own cards, whatever catalogue is on screen;
- `satellites --liste` does not name it unless it is on here; `--liste --dev` shows everything.

## Switching one on (developers)

The names today: `kybernos-auto`, `kybernos-knowledge`, `kybernos-pulse`, `kybernos-studio`, `templates`. Name only what was asked for. These commands write the **real profile** (`~/.dsh`) of the machine they run on: look at the plan of the update first, which writes nothing.

Where the app you use runs from a promoted copy ([stable-and-dev.md](stable-and-dev.md)), these commands are run from
that copy. On a machine without one, run them from the checkout (`./kybernos-update`).

```bash
~/.kybernos-stable/current/kybernos-update --dry
```

```bash
node ~/.kybernos-stable/current/scripts/dsh-lifecycle.mjs satellites --activer kybernos-auto kybernos-knowledge kybernos-pulse kybernos-studio templates
```

```bash
~/.kybernos-stable/current/kybernos-update
```

Then restart Kybernos. `./kybernos-update` is needed when the satellite was never installed in this profile, which is the case after an update took it out. For a switch of the core alone (`--activer templates`), the restart is enough.

The card in the Suite is then a normal one that keeps its « Experimental » mark. `--desactiver <name>` switches it off again, and so does the card's switch (the Suite cannot switch it back on). The choice is kept in `~/.dsh/kybernos/satellites-actives.json`, in its `developpement` list: it survives updates, `--tout` and safe mode. A satellite is on while in development only if it is in that list **and** in `actives`, so a list saved before the state existed never counts as a choice.

## Releasing it

Mark it `"actif"` (set the value: removing the field leaves it listed but off on machines that have an activation file), set `"default": "on"` in its `plugin.json`, rebuild the catalogue (for a switch of the core, this is what removes its card), update the table above and the pinned list in `scripts/test-in-development.mjs`.

At the next update it comes on everywhere, except where it was switched off by name — in the Suite or with `--desactiver`, before or during the development period. The Widget had no `defaut` before it went into development, so a switch-off made then was never recorded: marking it `actif` switches it on for those machines too.

## What is not covered

- The Widget's Mac menu-bar app (`packages/kybernos-pulse/helper/`) is built by hand and is not touched: a copy already built stays on the Mac and gets no state from a Kybernos where the Widget is off.
- The Suite's card of a core switch has no « How it works » text.
- The new-chat examples shelf (`/kybernos/templates-catalogue`) is not the Templates section and stays.
- An older copy of the Suite or of the robot knows nothing of the state.
- As for any module added then: one released while a machine is in safe mode is recorded as switched off when it leaves safe mode.
