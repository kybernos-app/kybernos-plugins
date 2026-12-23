# Vendored code of `@local/kybernos-db`

## MapLibre GL JS 5.24.0 — BSD 3-Clause License

- files: `vendor/maplibre-gl.js` (the official UMD build, with the worker inlined) and `vendor/maplibre-gl.css`, both as published, not edited
- licence text: `vendor/MAPLIBRE-LICENSE` (the package's own `LICENSE.txt`: MapLibre contributors, the Mapbox 1.13 code it descends from, glfx.js, d3-color and the other notices it carries)
- source: the npm tarball https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-5.24.0.tgz (published 2026-04-23, the last 5.x release), taken from the official registry only
- tarball integrity (npm): `sha512-ALyFxgtd5R+65UqZ/++lOqwWcC0SNho9c27fYSyLmG7AfnAul2o46F05aDJGPbFU57wos9dgcIySHs0Xe6ia3A==` (sha1 `a8059371cdbeb04a62850ccc22cb37783928a10d`)
- sha256 of the files:
  - `maplibre-gl.js`  `45a9b07a9189ce56054c620a947ccf41e291e58c95e9b61533b740aaa65ee5cb`
  - `maplibre-gl.css` `ab1e70d59ec40465bae7e7030da2f3ccf28133fd502e62bd598eefbadfd7a732`
  - `MAPLIBRE-LICENSE` `ee5fc05a0677eaf69601d2c7db0d9ecd6cc27c3abc1d0733bc9ed34707cf8ef2`
- copyright: (c) 2023 MapLibre contributors; portions (c) 2020 Mapbox

What it is used for: the Map view of the Tables page (a view kind of any table that has a latitude and a longitude). The host half serves the two files at `/kybernos-db/vendor/maplibre-gl.js` and `/kybernos-db/vendor/maplibre-gl.css`, behind the same guards as the data routes; the page loads them only when the person opens a Map view. The library makes no request of its own: the style and the tiles come from `tiles.openfreemap.org`, the one host the manifest names (`net:tiles.openfreemap.org`), asked without a cookie and without a referrer.

To update: take a newer tarball from the npm registry, replace the three files, recompute the hashes above, run `node packages/kybernos-db/test-vendor.mjs` (it checks the hashes) and look at a Map view in a sandbox.

## PDF.js (pdfjs-dist) 4.10.38 — Apache License 2.0

- files: `vendor/pdf.min.mjs` and `vendor/pdf.worker.min.mjs`, the package's `legacy/build/` files (older phones), as published, not edited
- licence text: `vendor/PDFJS-LICENSE` (the package's own `LICENSE`)
- source: the npm tarball https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-4.10.38.tgz, taken from the official registry only; npm listed no advisory for it on 2026-12-23
- tarball integrity (npm): `sha512-/Y3fcFrXEAsMjJXeL9J8+ZG9U01LbuWaYypvDW2ycW1jL269L3js3DVBjDJ0Up9Np1uqDXsDrRihHANhZOlwdQ==`
- sha256 of the files:
  - `pdf.min.mjs` `44ec6f011027ee77791386b66c14876a5fc29e20bf0433c07c6726fff7212b72`
  - `pdf.worker.min.mjs` `bd88805178a26c729db8c0107a5b630cb900ec070f4d8c7529a3e45530afd41d`
  - `PDFJS-LICENSE` `0d542e0c8804e39aa7f37eb00da5a762149dc682d7829451287e11b938e94594`
- copyright: Mozilla Foundation and the PDF.js contributors

What it is used for: the signing page (`esign/page/`) shows the document to sign. This version is the last line that is two files with no companion folder. The package's character maps and standard fonts are not vendored (no font file in this repository): a PDF that does not embed its fonts is shown with the reader's system fonts. It makes no request of its own.

## pdf-lib 1.17.1 — MIT License

- file: `vendor/pdf-lib.esm.min.js` (the package's `dist/` file, with its dependencies inside: `@pdf-lib/standard-fonts` and `@pdf-lib/upng` (MIT), `pako` (MIT and Zlib), `tslib` (0BSD)), as published, not edited
- licence text: `vendor/PDF-LIB-LICENSE.md` (the package's own `LICENSE.md`)
- source: the npm tarball https://registry.npmjs.org/pdf-lib/-/pdf-lib-1.17.1.tgz, taken from the official registry only; npm listed no advisory for it on 2026-12-23
- tarball integrity (npm): `sha512-V/mpyJAoTsN4cnP31vc0wfNA1+p20evqqnap0KLoRUN0Yk/p3wN52DOEsL4oBFcLdb76hlpKPtzJIgo67j/XLw==`
- sha256 of the files:
  - `pdf-lib.esm.min.js` `72c052d97b4d5d9fa6cdbdcb7ad709f03d4ddb1122390cb3afeba4d88651d969`
  - `PDF-LIB-LICENSE.md` `f2c9fc00fdb66eb99ac156ba52d734af66d8d309f65753ae809ad34ee2883bcb`
- copyright: (c) 2019 Andrew Dillon

What it is used for: the host stamps the signatures and adds the certificate (`esign/pdf.mjs`). It is read when a request is made or signed, never when DSH starts, and never served to a browser.

To update either: replace the files from a newer tarball, recompute the hashes, run `test-vendor.mjs` and `test-signing.mjs`, and look at the signing page (`node scripts/preview-signing-page.mjs`).
