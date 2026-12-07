# The core page bundle, in pieces

`packages/kybernos-plugin/client.js` is one factory of about 49,000 lines that DSH loads in one go. Every function in it shares the factory's scope, so it cannot be split
into modules without a bundler. These files are the same text cut into consecutive slices, one per area of the app (settings, Agent Team sheet, automations, new chat…):
**`client.js` is their concatenation, byte for byte**, so working on a piece can never change what runs.

- Edit a piece, then `node scripts/client-parts.mjs build` (rewrites `client.js`).
- Edited `client.js` directly (or merged a branch that did)? `node scripts/client-parts.mjs split` (rewrites the pieces).
- `scripts/test-client-parts.mjs` (in the gate) fails when the two differ.

The pieces start at the heading comments listed in `parts.json`. To cut finer, add an entry there with a heading that occurs once, then run `split`.
A piece is not valid JavaScript on its own (it is a slice of one function), so it is never imported or run.
