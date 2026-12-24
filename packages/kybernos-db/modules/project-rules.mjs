// What the field types cannot say about a project of the shipped Projects module, as data the store reads (store/db.mjs, `MODULE_RULES`). Pure, no import: the store loads it.
//
// The rules hold only where that very module, active and at one of `versions`, made the table: a person's own table named « project », a module of theirs with the same id, or the
// fields they added to the 1.0 table under these names are never judged. A version that keeps these fields adds itself to `versions`.

/** `fields[key](value)` answers null, or `{ code, message }` when the value (never empty, already in its canonical form) is refused. */
export const PROJECT_RULES = Object.freeze({
  module: 'projects',
  source: 'shipped',
  versions: Object.freeze(['1.1.0']),
  object: 'project',
  fields: Object.freeze({
    progress: (v) => (v >= 0 && v <= 100 ? null : { code: 'range', message: 'a number from 0 to 100' }),
    currency: (v) => (/^[A-Z]{3}$/.test(v) ? null : { code: 'format', message: 'a code of three capital letters, like EUR' }),
  }),
})
