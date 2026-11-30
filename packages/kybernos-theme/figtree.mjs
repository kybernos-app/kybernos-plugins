// Figtree, the default font of Kybernos on the web and on the phone: the four files of vendor/figtree/ (SIL OFL 1.1, see
// vendor/NOTICES.md) and the `@font-face` rules that declare them. They are served by this plugin from the machine itself;
// nothing asks a font service for anything.
//
// Latin only: a character Figtree does not draw (Arabic, Cyrillic, Greek, CJK…) falls through to the next family of the
// stack, the device's own font.
//
// The browser half is one file without imports, so it repeats FAMILY, FILES and the rule below (test-client.mjs checks the
// two stay identical).
export const FIGTREE_ROUTE = '/kybernos-theme/vendor/figtree/'
export const FIGTREE_FAMILY = 'Figtree'

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF'

/** `[file, style, unicode-range]`: the variable weight axis (300 to 900) is in each file. */
export const FIGTREE_FACES = [
  ['figtree-latin-wght-normal.woff2', 'normal', LATIN],
  ['figtree-latin-ext-wght-normal.woff2', 'normal', LATIN_EXT],
  ['figtree-latin-wght-italic.woff2', 'italic', LATIN],
  ['figtree-latin-ext-wght-italic.woff2', 'italic', LATIN_EXT]
]
export const FIGTREE_FILES = FIGTREE_FACES.map((face) => face[0])

/** The rules, with the files under `base` (a path that ends with a slash). A browser downloads a file only when a glyph needs it. */
export const figtreeCss = (base = FIGTREE_ROUTE) => FIGTREE_FACES.map(([file, style, range]) =>
  "@font-face{font-family:'" + FIGTREE_FAMILY + "';font-style:" + style + ";font-weight:300 900;font-display:swap;src:url('" + base + file + "') format('woff2');unicode-range:" + range + '}').join('')
