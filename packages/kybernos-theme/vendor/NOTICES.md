# Third-party notices: `kybernos-theme/vendor/`

Two third-party components live here: the Lottie runtime and the Figtree font. (A frozen copy of Catppuccin, Rosé Pine and Selenized palettes used to be
here for a colour compiler that was never wired in; it was removed as dead code and is recoverable from
git history, with its licenses, if the compiler is ever built.)

## Lottie runtime: `lottie_light.min.js`

| Local file | Upstream source | License | Version |
|---|---|---|---|
| `lottie_light.min.js` | https://cdnjs.cloudflare.com/ajax/libs/bodymovin/5.12.2/lottie_light.min.js (build of https://github.com/airbnb/lottie-web) | MIT | lottie-web 5.12.2, unmodified |

SHA-256: `23cd2c01be3d4da8bb664645d03afaff40879c62dc5f8dfe075ab3aa35c108f3`

It plays the Lottie animations a user imports as thinking loaders. The light build has no
expression engine, so an imported file cannot run code. It is served by the host plugin at
`/kybernos-theme/vendor/lottie.js`; nothing is fetched from a CDN at run time.

License text, as published with lottie-web 5.12.2 (`LICENSE.md`):

```
The MIT License (MIT)

Copyright (c) 2015 Bodymovin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Figtree: `figtree/`

| Local files | Upstream source | License | Version |
|---|---|---|---|
| `figtree-latin-wght-normal.woff2`, `figtree-latin-ext-wght-normal.woff2`, `figtree-latin-wght-italic.woff2`, `figtree-latin-ext-wght-italic.woff2` | npm `@fontsource-variable/figtree` (`files/`), built from https://github.com/erikdkennedy/figtree | SIL OFL 1.1 | 5.3.0, unmodified |

SHA-256:

- `4ba7d3d096695818fe0686be4f1e82c6b05134e18a22260336130335027462dd` latin, normal
- `bf7828e2c258cffcfa50a048ee388a36b95bc16b452e8d36fa797635dbe15965` latin-ext, normal
- `7242fa62d13d46172816b266f03c027999faa3755a52c2124bc2c440f6f4b983` latin, italic
- `a0cc105b3241fe952fd58ba226633f8ba733b16fd5419affbda6c8cc5c627a0b` latin-ext, italic

The licence, as published with the package, is `figtree/OFL.txt` (no Reserved Font Name is declared).
It is the default font of Kybernos. The host plugin serves the files at
`/kybernos-theme/vendor/figtree/<file>`; nothing is fetched from a font service at run time.
They hold Latin glyphs only: other scripts are drawn with the device's own font.

