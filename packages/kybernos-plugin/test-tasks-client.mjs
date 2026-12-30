// Test of the pure helpers of the Automations page and of the host calls: what to do with a
// reply (or a failure) of a host route, the cron / one-time / date labels, the export and the
// clone, and that every translation key the page uses exists in both languages.
// It extracts the KB-TASKS-CLIENT block of client.js (the file is a browser bundle with no exports).
// Usage: node packages/kybernos-plugin/test-tasks-client.mjs   (exit 0 = everything passes)
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { table as kbTable, I18N_DIR } from './lib-i18n-test.mjs'

const src = readFileSync(fileURLToPath(new URL('./client.js', import.meta.url)), 'utf8')
const m = src.match(/\/\/ KB-TASKS-CLIENT-BEGIN([\s\S]*?)\/\/ KB-TASKS-CLIENT-END/)
if (m === null) { console.error('KB-TASKS-CLIENT block not found in client.js'); process.exit(1) }
const mod = await import('data:text/javascript,' + encodeURIComponent(m[1] + '\nexport { kbSugSeenRead, kbSugSeenWrite, kbSugUnseen, kbSugSeenAfterLook, kbJournalOrder, KB_SUG_SEEN_KEY, kbTasksNeeds, kbTasksNeedsKind, kbSuggestedList, kbTasksLastSessions, kbTasksRunningIds, kbSuggestionMeta, kbSuggestionSummary, KB_ROUTES_WITH_LOCAL_FALLBACK, kbRemoteOutcome, kbMachineTz, kbCronHuman, kbCronTime, kbCronAt, kbCronOnDays, kbCronMinuteHour, kbCronWindow, kbCronWindowOf, kbOnceLabel, kbZoneLabel, kbEditChatText, kbTaskWho, kbFmtWhen, kbTasksList, kbExportTask, kbCloneDefinition, kbTaskError, kbTaskTriggerCode, kbTriggerParts, kbListState, KB_TASK_ERRORS }'))
let fails = 0
const eq = (label, got, want) => { const ok = got === want; if (!ok) { fails++; console.log('FAIL', label, '| got', got, '| want', want) } else console.log('ok  ', label) }

// The real translation table: KB_T as the page builds it (i18n/fr.json + i18n/en.json, through lib-i18n-test.mjs).
const table = kbTable()
const tr = (lang) => (key) => (table[key] !== undefined ? table[key][lang] : '?' + key)
const en = tr('en'); const fr = tr('kybernos')

/* ── What to do with the answer of a host route ──────────────────────────── */
const R = (status, json) => ({ ok: status >= 200 && status < 300, status, json })
const out = (name, reply, failure) => mod.kbRemoteOutcome(name, reply, failure)
eq('a JSON answer is used', out('kybers/tasks', R(200, { ok: true, tasks: [] }), null).use, 'remote')
eq('an answer that says ok:false is used too (it carries the reason)', JSON.stringify(out('kybers/tasks', R(200, { ok: false, error: 'x' }), null).value), '{"ok":false,"error":"x"}')
eq('404: this host has no routes, switch to the local copy', JSON.stringify(out('kybers/load', R(404, undefined), null)), '{"use":"fallback","hostHasNoRoutes":true}')
eq('404 on tasks too', out('kybers/tasks', R(404, undefined), null).hostHasNoRoutes, true)
eq('a 500 on a route with a local copy falls back for this call only', JSON.stringify(out('kybers/load', R(500, undefined), null)), '{"use":"fallback","hostHasNoRoutes":false}')
eq('a dropped request on a route with a local copy never disables the host', JSON.stringify(out('kybers/load', null, new Error('network down'))), '{"use":"fallback","hostHasNoRoutes":false}')
eq('a refusal with a reason (401) is shown as it is, not as "workspaceFiles unavailable"', JSON.stringify(out('kybers/tasks', R(401, { ok: false, error: 'sign-in required' }), null).value), '{"ok":false,"error":"sign-in required"}')
eq('413 too', out('kybers/tasks', R(413, { ok: false, error: 'request body too large' }), null).value.error, 'request body too large')
eq('an HTML error page says the status', JSON.stringify(out('kybers/tasks', R(502, undefined), null).value), '{"ok":false,"error":"HTTP 502"}')
eq('a dropped request on tasks says why', JSON.stringify(out('kybers/tasks', null, new Error('network down'))), '{"use":"error","value":{"ok":false,"error":"network down"}}')
eq('a 200 that is not JSON is reported', out('kybers/tasks', R(200, undefined), null).value.error, 'unexpected reply')
eq('write routes that have a local message keep falling back', ['kybers/yaml', 'kybers/save', 'kybers/ui-save'].map((n) => out(n, R(500, undefined), null).use).join(','), 'fallback,fallback,fallback')
eq('routes without a local copy are not in the fallback set', ['kybers/tasks', 'kybers/create', 'kybers/art-action'].some((n) => mod.KB_ROUTES_WITH_LOCAL_FALLBACK.has(n)), false)

/* ── Cron labels: exact, or the expression itself ────────────────────────── */
const cron = (c, t, locale, zone) => mod.kbCronHuman(c, t || en, locale, zone)
eq('every Monday', cron('0 8 * * 1'), 'Every Monday, 08:00')
eq('weekdays with minutes', cron('30 9 * * 1-5'), 'Weekdays, 09:30')
eq('every day', cron('0 8 * * *'), 'Every day, 08:00')
eq('Friday is in 24 h like the others (it read "4:00 PM")', cron('0 16 * * 5'), 'Every Friday, 16:00')
eq('French', cron('0 16 * * 5', fr, 'fr'), 'Chaque vendredi, 16:00')
// A5-09: the common shapes read as words (\u00ab Every 2 hours \u00bb used to read \u00ab Cron expression \u00b7 0 */2 * * * \u00bb).
eq('every 2 hours', cron('0 */2 * * *'), 'Every 2 hours')
eq('every 6 hours', cron('0 */6 * * *'), 'Every 6 hours')
eq('every 6 hours, at :30', cron('30 */6 * * *'), 'Every 6 hours at :30')
eq('every hour', cron('0 * * * *'), 'Every hour')
eq('every hour at :15', cron('15 * * * *'), 'Every hour at :15')
eq('every 15 minutes', cron('*/15 * * * *'), 'Every 15 minutes')
eq('every minute', cron('* * * * *') + '|' + cron('*/1 * * * *'), 'Every minute|Every minute')
eq('the 1st of the month', cron('0 8 1 * *', en, 'en'), 'Every month on the 1st, 08:00')
eq('ordinals: 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd', [2, 3, 4, 11, 12, 13, 21, 22, 23].map((d) => cron('0 8 ' + d + ' * *', en, 'en').replace(/^.* the (\d+[a-z]+),.*$/, '$1')).join(' '), '2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd')
eq('French says \u00ab le 1er \u00bb', cron('0 8 1 * *', fr, 'fr'), 'Chaque mois le 1er, 08:00')
eq('French: a plain day', cron('30 9 15 * *', fr, 'fr'), 'Chaque mois le 15, 09:30')
eq('any single weekday: Tuesday', cron('30 10 * * 2', en, 'en'), 'Every Tuesday, 10:30')
eq('...Sunday is 0 and 7', cron('0 9 * * 0', en, 'en') + '|' + cron('0 9 * * 7', en, 'en'), 'Every Sunday, 09:00|Every Sunday, 09:00')
eq('...in French', cron('30 10 * * 2', fr, 'fr'), 'Chaque mardi, 10:30')
eq('a wall-clock sentence names another zone', cron('0 8 * * *', en, 'en', 'Kolkata'), 'Every day, 08:00 (Kolkata)')
eq('...an interval has no wall clock, so no zone', cron('0 */2 * * *', en, 'en', 'Kolkata') + '|' + cron('*/15 * * * *', en, 'en', 'Kolkata'), 'Every 2 hours|Every 15 minutes')
// What a sentence cannot say exactly stays the expression (a wrong sentence is worse than the cron).
for (const [c, why] of [['30 23 31 * *', 'the 31st: not every month has one'], ['0 8 29 * *', 'the 29th: not every February has one'], ['0 9 * 3 *', 'a month'], ['0 */5 * * *', 'every 5 hours: 0, 5, 10, 15, 20, then 0 again'], ['*/7 * * * *', 'every 7 minutes: 56 then 0 is 4 minutes'], ['0 17,8 * * *', 'an hour list out of order'], ['0 8,12,16,20,22,23,23 * * *', 'an hour list of seven'], ['0 8-8 * * *', 'a window that fires once'], ['0 8-20/13 * * *', 'a step wider than the window: it fires once'], ['0 8-24 * * *', 'hour 24'], ['0 8-20/4 * * 1,3', 'a window on two weekdays'], ['0 8-20/4 15 * *', 'a window on the 15th'], ['0 8,12 * 3 *', 'a list in March'],['*/10 8-20/4 * * *', 'a window with no fixed minute'], ['0 8 * * 1,3', 'two weekdays'], ['0 8 1 * 1', 'a day of the month AND a weekday'], ['99 99 * * *', 'not a time'], ['60 8 * * *', 'minute 60'], ['*/15 9-17 * * 1-5', 'working hours']]) {
  eq('shown as the expression: ' + c + ' (' + why + ')', cron(c), 'Cron expression \u00b7 ' + c)
}
// A5-31: the time of day of a schedule, read and rewritten by the form's time field.
eq('the time of a daily schedule', JSON.stringify(mod.kbCronTime('15 9 * * 1-5')), '{"hh":9,"mi":15}')
eq('...a custom expression has none', String(mod.kbCronTime('0 */6 * * *')) + '|' + String(mod.kbCronTime('0 8,17 * * *')) + '|' + String(mod.kbCronTime('banana')), 'null|null|null')
eq('...a monthly one has one', JSON.stringify(mod.kbCronTime('30 7 1 * *')), '{"hh":7,"mi":30}')
eq('changing the time keeps the days (the presets used to overwrite 09:15 with 08:00)', mod.kbCronAt('15 9 * * 1-5', 7, 30), '30 7 * * 1-5')
eq('...a bad time is refused', String(mod.kbCronAt('15 9 * * 1-5', 24, 0)) + '|' + String(mod.kbCronAt('0 */6 * * *', 7, 30)), 'null|null')
eq('the days of a preset keep the time', mod.kbCronOnDays('15 9 * * 1-5', '*'), '15 9 * * *')
// A window of hours, a list of hours: read as words (the Kaby wake-up is "0 8-20/4 * * *", which used to read as the expression).
eq('a window of hours with a step', cron('0 8-20/4 * * *'), 'Every 4 hours, from 08:00 to 20:00')
eq('...the last time is the last one the step reaches (8, 10, ... 22)', cron('0 8-22/2 * * *') + '|' + cron('0 8-21/4 * * *'), 'Every 2 hours, from 08:00 to 22:00|Every 4 hours, from 08:00 to 20:00')
eq('...with no step it is every hour', cron('0 9-17 * * *'), 'Every hour, from 09:00 to 17:00')
eq('...the minute is in both times', cron('30 8-20/4 * * *'), 'Every 4 hours, from 08:30 to 20:30')
eq('...in French', cron('0 8-20/4 * * *', fr, 'fr'), 'Toutes les 4 heures, de 08:00 à 20:00')
eq('...it has a wall clock, so it names another zone', cron('0 8-20/4 * * *', en, 'en', 'Kolkata'), 'Every 4 hours, from 08:00 to 20:00 (Kolkata)')
eq('a list of hours', cron('0 8,12,16,20 * * *'), 'Every day at 08:00, 12:00, 16:00, 20:00')
eq('...in French, with a minute', cron('15 8,17 * * *', fr, 'fr'), 'Chaque jour à 08:15, 17:15')
eq('a window on weekdays (what the Weekdays preset makes of it)', cron('0 8-20/4 * * 1-5') + '|' + cron('0 8-20/4 * * 1-5', fr, 'fr'), 'Weekdays, every 4 hours, from 08:00 to 20:00|Jours ouvrés, toutes les 4 heures, de 08:00 à 20:00')
eq('...on one weekday, with the zone', cron('0 8-20/4 * * 1', en, 'en', 'Kolkata') + '|' + cron('0 8-20/4 * * 5', fr, 'fr'), 'Every Monday, every 4 hours, from 08:00 to 20:00 (Kolkata)|Chaque vendredi, toutes les 4 heures, de 08:00 à 20:00')
eq('a list on weekdays and on one weekday', cron('0 8,17 * * 1-5') + '|' + cron('30 8,17 * * 0', fr, 'fr'), 'Weekdays, 08:00, 17:00|Chaque dimanche, 08:30, 17:30')
eq('a preset keeps a window of hours and changes only the days', mod.kbCronOnDays('0 8-20/4 * * *', '1-5'), '0 8-20/4 * * 1-5')
eq('...and a list, and an interval of hours', mod.kbCronOnDays('0 8,12,16,20 * * *', '1') + '|' + mod.kbCronOnDays('0 */6 * * *', '1'), '0 8,12,16,20 * * 1|0 */6 * * 1')
eq('...the days of the month and the month go, as for any preset', mod.kbCronOnDays('0 8-20/4 15 3 *', '*'), '0 8-20/4 * * *')
eq('...a schedule with no fixed minute (every 5 minutes) still becomes the preset at the default time, never a frequent one', mod.kbCronOnDays('*/5 * * * *', '1') + '|' + mod.kbCronOnDays('* 8-20 * * *', '*') + '|' + mod.kbCronOnDays('banana', '*'), '0 8 * * 1|0 8 * * *|0 8 * * *')
eq('the fields a preset keeps: one time, a window, a list; not a free minute', ['15 9 * * 1-5', '0 8-20/4 * * *', '0 8,17 * * *', '*/5 * * * *', 'banana'].map((c) => JSON.stringify(mod.kbCronMinuteHour(c))).join('|'), '{"mi":"15","hh":"9"}|{"mi":"0","hh":"8-20/4"}|{"mi":"0","hh":"8,17"}|null|null')
// The form's « Every N hours » row reads and writes the window with these two.
eq('an hour window is read as its fields', JSON.stringify(mod.kbCronWindow('0 8-20/4 * * *')), '{"mi":0,"from":8,"to":20,"step":4,"days":"*","ok":true}')
eq('...on weekdays, with a minute, a step of one written without the step', JSON.stringify(mod.kbCronWindow('30 9-17 * * 1-5')), '{"mi":30,"from":9,"to":17,"step":1,"days":"1-5","ok":true}')
eq('...a window that cannot fire twice is read but not ok (the form says so)', ['0 8-8 * * *', '0 20-8/4 * * *', '0 8-20/13 * * *', '0 8-24 * * *', '0 8-20/0 * * *'].map((c) => mod.kbCronWindow(c).ok).join(','), 'false,false,false,false,false')
eq('...a time of day, a list, an interval, a day of the month, a month are not windows', ['0 8 * * *', '0 8,12 * * *', '0 */4 * * *', '0 8-20/4 15 * *', '0 8-20/4 * 3 *', '*/10 8-20/4 * * *', 'banana'].map((c) => mod.kbCronWindow(c)).join(','), ',,,,,,')
eq('the window is written back, a step of one without the step', mod.kbCronWindowOf(0, 8, 20, 4, '*') + '|' + mod.kbCronWindowOf(30, 9, 17, 1, '1-5'), '0 8-20/4 * * *|30 9-17 * * 1-5')
eq('a written window reads back to the same fields', JSON.stringify(mod.kbCronWindow(mod.kbCronWindowOf(15, 7, 19, 3, '5'))), '{"mi":15,"from":7,"to":19,"step":3,"days":"5","ok":true}')
eq('not a cron: shown as written', cron('banana'), 'banana')
eq('empty', cron(''), '')

/* ── One-time and dates ──────────────────────────────────────────────────── */
// A5-10: one style, the board's own (\u00ab Sat, Oct 17 \u00b7 10:00 \u00bb), in the language of the page; never dd/mm.
eq('one-time label: weekday, day, month, then the time', mod.kbOnceLabel('2026-10-17T10:00', en, 2026, 'en'), 'One time \u00b7 Sat, Oct 17 \u00b7 10:00')
eq('...the year only when it is not this year', mod.kbOnceLabel('2027-01-01T09:00', en, 2026, 'en'), 'One time \u00b7 Fri, Jan 1, 2027 \u00b7 09:00')
eq('...in French', mod.kbOnceLabel('2026-10-17T10:00', fr, 2026, 'fr'), 'Une seule fois \u00b7 sam. 17 oct. \u00b7 10:00')
eq('...05/10 can no longer be read as the 10th of May', /\b0?5\/10\b/.test(mod.kbOnceLabel('2026-10-05T09:05', en, 2026, 'en')), false)
eq('...it names another zone', mod.kbOnceLabel('2026-10-17T10:00', en, 2026, 'en', 'Kolkata'), 'One time \u00b7 Sat, Oct 17 \u00b7 10:00 (Kolkata)')
eq('a zone is shown by its city', [mod.kbZoneLabel('Asia/Kolkata'), mod.kbZoneLabel('America/Argentina/Buenos_Aires'), mod.kbZoneLabel('UTC'), mod.kbZoneLabel(''), mod.kbZoneLabel(undefined)].join('|'), 'Kolkata|Buenos Aires|UTC||')
eq('UJ-175: a date written in UTC (Z) is read in the zone it is shown in, not as written', [mod.kbOnceLabel('2026-11-04T13:52:00Z', en, 2026, 'en', '', 'Europe/Paris'), mod.kbOnceLabel('2026-11-04T13:52:00Z', en, 2026, 'en', '', 'UTC'), mod.kbOnceLabel('2026-11-04T13:52', en, 2026, 'en', '', 'Europe/Paris')].join(' | '), ['One time \u00b7 Wed, Nov 4 \u00b7 14:52', 'One time \u00b7 Wed, Nov 4 \u00b7 13:52', 'One time \u00b7 Wed, Nov 4 \u00b7 13:52'].join(' | '))
eq('an unreadable date is just "One time" (it used to be an empty cell)', mod.kbOnceLabel('', en, 2026) + '|' + mod.kbOnceLabel(undefined, en, 2026), 'One time|One time')
eq('a run time is shown in the zone of the automation (New York)', mod.kbFmtWhen('2026-10-12T12:00:00.000Z', 'America/New_York'), '12/10 08:00')
eq('...Tokyo', mod.kbFmtWhen('2026-10-12T12:00:00.000Z', 'Asia/Tokyo'), '12/10 21:00')
eq('...UTC', mod.kbFmtWhen('2026-10-12T12:00:00.000Z', 'UTC'), '12/10 12:00')
eq('midnight is 00:00, not 24:00', mod.kbFmtWhen('2026-10-12T22:00:00.000Z', 'Europe/Paris'), '13/10 00:00')
eq('an unreadable date is a dash, never NaN', mod.kbFmtWhen('garbage', 'UTC') + mod.kbFmtWhen(null, 'UTC') + mod.kbFmtWhen('', 'UTC'), '\u2014\u2014\u2014')
eq('an unknown zone falls back to the browser time', /^\d\d\/\d\d \d\d:\d\d$/.test(mod.kbFmtWhen('2026-10-12T12:00:00.000Z', 'Mars/Phobos')), true)
eq('no zone: the browser time', /^\d\d\/\d\d \d\d:\d\d$/.test(mod.kbFmtWhen('2026-10-12T12:00:00.000Z')), true)
eq('the machine zone is a real zone', Intl.supportedValuesOf('timeZone').includes(mod.kbMachineTz()) || mod.kbMachineTz() === 'UTC', true)

/* ── List, export, clone, messages ───────────────────────────────────────── */
eq('a null entry in the list is dropped (it crashed the whole page)', mod.kbTasksList([null, { id: 'a' }, 'x', [], undefined, 5, { id: 'b' }]).map((t) => t.id).join(','), 'a,b')
eq('not an array: empty', mod.kbTasksList(undefined).length + mod.kbTasksList({}).length, 0)
eq('a suggestion is not an automation of the list', mod.kbTasksList([{ id: 'a' }, { id: 's', suggested: true }, { id: 'b', suggested: false }]).map((t) => t.id).join(','), 'a,b')
eq('...and is the only thing in the suggested list', mod.kbSuggestedList([{ id: 'a' }, { id: 's', suggested: true }]).map((t) => t.id).join(','), 's')
/* ── Suggestions tab (list items 04 and 07): the dot lights for what is new, the tab counts what waits, the Journal is newest first ── */
{
  const store = (init) => { let v = init === undefined ? null : init; return { getItem: () => v, setItem: (k, x) => { v = x }, peek: () => v } }
  const sug = [{ id: 'a', suggested: true }, { id: 'b', suggested: true }]
  eq('nothing was looked at: every waiting suggestion is new (the dot lights)', mod.kbSugUnseen(sug, []), 2)
  eq('...after a look at the tab none is new (the dot goes off)', mod.kbSugUnseen(sug, mod.kbSugSeenAfterLook(sug)), 0)
  eq('...a suggestion that comes after the look lights the dot again, for it alone', mod.kbSugUnseen(sug.concat([{ id: 'c', suggested: true }]), mod.kbSugSeenAfterLook(sug)), 1)
  eq('what was looked at keeps only the ids that still wait (one that was accepted or ignored drops out)', mod.kbSugSeenAfterLook([{ id: 'b', suggested: true }]).join(','), 'b')
  eq('not a list, or entries without an id: nothing to count, nothing to keep', mod.kbSugUnseen(null, null) + mod.kbSugUnseen([null, 'x'], []) + mod.kbSugSeenAfterLook(undefined).length + mod.kbSugSeenAfterLook([{ name: 'n' }, null]).length, 0)
  const st = store()
  mod.kbSugSeenWrite(['a', 'b'], st)
  eq('the looked-at ids are kept in the browser under their own key, and read back', JSON.stringify([st.peek() !== null, mod.kbSugSeenRead(st).join(','), mod.KB_SUG_SEEN_KEY]), JSON.stringify([true, 'a,b', 'kybernos.tasks.sug-seen']))
  eq('a damaged or foreign value reads as « nothing looked at » (a list keeps only its strings)', mod.kbSugSeenRead(store('{not json')).length + mod.kbSugSeenRead(store('{"a":1}')).length + mod.kbSugSeenRead(store('[1,"x",null]')).length, 1)
  eq('no storage at all (a private window): the write does nothing and the read is empty', mod.kbSugSeenRead({ getItem: () => { throw new Error('blocked') } }).length + (mod.kbSugSeenWrite(['a'], { setItem: () => { throw new Error('blocked') } }) === undefined ? 0 : 1), 0)
  const row = (id, cls, lastRun) => ({ id, lastCls: cls, _t: { lastRun } })
  eq('the Journal puts what runs now first, then the newest run, then the ones that never ran, the list order among equals', mod.kbJournalOrder([row('never1', '', undefined), row('old', 'ok', '2026-11-01T10:00:00Z'), row('now', 'run', '2026-10-01T10:00:00Z'), row('new', 'ok', '2026-11-20T10:00:00Z'), row('never2', '', null)]).map((r) => r.id).join(','), 'now,new,old,never1,never2')
  eq('the Journal order takes a bad input for an empty list and keeps every row', JSON.stringify([mod.kbJournalOrder(null).length, mod.kbJournalOrder([row('a', '', undefined)]).length]), '[0,1]')
  eq('the page draws its tabs with the shared strip: Suggestions (with its count) first while something waits, Yours (named Active on a phone), the Journal, Discover, then the Team segment', /h\(KbTabsBar, \{ dataKb: 'automations-sections', value: section, onChange: setSection, tabs: autoTabs, extra: \[kbtaSegment\(team, section, \(\) => setSection\('team'\)\)\] \}\)/.test(src) && /waitingCount > 0 \? \{ id: 'suggestions', label: kbt\('tasks\.tab\.suggestions'\)\.replace\('\{n\}', String\(waitingCount\)\) \} : null/.test(src) && /kbt\(kbOnPhone\(\) === true \? 'tasks\.tab\.active' : 'tasks\.tab\.yours'\)/.test(src) && /list\.length > 0 \? \{ id: 'journal'/.test(src) && /window\.__KB_TABS__ = \{ Bar: KbTabsBar \}/.test(src), true)
  eq('the suggested card and the ideas of Kaby are the Suggestions tab\'s, no longer the automations\' (Yours keeps only the automations)', /const sugEl = \(section === 'suggestions' && sug\.length > 0\)/.test(src) && /const initEl = \(section !== 'suggestions' \|\|/.test(src), true)
  eq('the page opens on Suggestions once when something new waits, having the tab on screen is the look that clears the dot, and the tab goes when the last one is dealt with', /kbSugUnseen\(kbSuggestedList\(tasks\), kbSugSeenRead\(\)\) > 0\) setSection\('suggestions'\)/.test(src) && /kbSugSeenWrite\(kbSugSeenAfterLook\(w\)\); kbPublishTasks\(tasks\)/.test(src) && /section === 'suggestions' && Array\.isArray\(tasks\) === true && waitingCount === 0\) setSection\('yours'\)/.test(src), true)
  eq('the dot of the menu row (`review`) counts what is new since the last look, and `waiting` every suggestion', /review: kbSugUnseen\(waiting, kbSugSeenRead\(\)\), waiting: waiting\.length/.test(src), true)
  eq('on a phone the load reading is one small row: ticks, curve and second line stay behind it, except the line of another busy computer', /@media \(max-width:560px\)\{\.kbld-btn\{padding:6px 12px;gap:0;border-radius:12px\}\.kbld-btn \.kbld-ticks,\.kbld-btn \.kbld-l1 \.kbld-mini\{display:none\}/.test(src) && /\.kbld-l2row:not\(:has\(\.kbld-else\)\)\{display:none\}/.test(src), true)
  for (const k of ['tasks.tab.suggestions', 'tasks.tab.active', 'tasks.tab.journal', 'tasks.sug.tabempty']) eq('the string ' + k + ' exists in English and in French (the count of the tab is {n} in both)', typeof table[k] === 'object' && table[k].en.length > 0 && table[k].kybernos.length > 0 && (k !== 'tasks.tab.suggestions' || (table[k].en.includes('{n}') && table[k].kybernos.includes('{n}'))), true)
}
eq('the latest run of each automation names its session', JSON.stringify(mod.kbTasksLastSessions([{ id: 'a', history: [{ sessionId: 's1' }, { sessionId: 's2' }] }, { id: 'b', history: [] }, { id: 'c', history: [{ status: 'error', sessionId: null }] }, { id: 'd', suggested: true, history: [{ sessionId: 's9' }] }])), '[{"id":"a","sid":"s2"}]')
eq('V10-B1: skipped or failed latest ticks are ignored even if a sessionId is present', JSON.stringify(mod.kbTasksLastSessions([{ id: 'sk', history: [{ status: 'skipped', sessionId: 's-old', error: 'approval required' }] }, { id: 'fa', history: [{ status: 'failed', sessionId: 's-fail' }] }, { id: 'ok', history: [{ status: 'started', sessionId: 's-live' }] }])), '[{"id":"ok","sid":"s-live"}]')
eq('an automation is working when its latest session is running', mod.kbTasksRunningIds([{ id: 'a', sid: 's1' }, { id: 'b', sid: 's2' }, { id: 'c', sid: 'gone' }], { s1: { running: true }, s2: { running: false } }).join(','), 'a')
eq('V10-B1: authoritative sessionStatus running:false clears stale byId.running:true', mod.kbTasksRunningIds([{ id: 'a', sid: 'session-1' }], { 'session-1': { running: true } }, new Map([['session-1', { running: false }]])).length, 0)
eq('no sessions list: nothing is said to run', mod.kbTasksRunningIds([{ id: 'a', sid: 's1' }], null).length, 0)
eq('a suggestion shows its proof: count, period, place', mod.kbSuggestionMeta({ origin: { proof: { n: 14, span: '60 days', where: 'Gmail', note: 'same request' } } }).line, '14\u00d7 \u00b7 60 days \u00b7 Gmail')
eq('...and its note as the tooltip', mod.kbSuggestionMeta({ origin: { proof: { n: 14, note: 'same request' } } }).note, 'same request')
eq('the apps asked for come from the suggestions and the automations that are on, with who asks', JSON.stringify(mod.kbTasksNeeds([{ name: 'A', suggested: true, needs: ['gmail', 'googlecalendar'] }, { name: 'B', active: true, needs: ['gmail'] }, { name: 'C', active: false, needs: ['slack'] }, { name: 'D', active: true }, null])), '{"gmail":["A","B"],"googlecalendar":["A"]}')
eq('why an app is asked: run when an automation that is on needs it, set when only suggestions do', JSON.stringify(mod.kbTasksNeedsKind([{ name: 'A', suggested: true, needs: ['gmail', 'googlecalendar'] }, { name: 'B', active: true, needs: ['gmail'] }, { name: 'C', active: false, needs: ['slack'] }, { name: 'D', active: true }, null])), '{"gmail":"run","googlecalendar":"set"}')
eq('a suggestion with no proof shows nothing', JSON.stringify(mod.kbSuggestionMeta({ name: 'x' })), '{"line":"","note":""}')
{
  // The plain summary of a suggestion: job = first line of the prompt, steps = the other lines without their numbers, why = the note of the proof.
  const s = mod.kbSuggestionSummary({ prompt: 'Prepare a changelog, never publish.\n\n1. Read the git log.\n2. Write the entry.\n3. Stop there.', origin: { proof: { n: 2, span: '2 days', where: 'Coach', note: 'Same gap in two runs.' } } })
  eq('the job is the first line of the prompt', s.what, 'Prepare a changelog, never publish.')
  eq('the steps are the other lines, their numbers dropped', s.steps.join('|'), 'Read the git log.|Write the entry.|Stop there.')
  eq('numbered steps are drawn as an ordered list', s.numbered, true)
  eq('why is the note of the proof, what was seen stays for the detail', s.why + ' / ' + s.seen, 'Same gap in two runs. / 2× · 2 days · Coach')
  eq('without a note, the count and period say why', mod.kbSuggestionSummary({ prompt: 'x', origin: { proof: { n: 4, span: '11 days' } } }).why, '4× · 11 days')
  eq('...and then nothing is repeated in the detail', mod.kbSuggestionSummary({ prompt: 'x', origin: { proof: { n: 4, span: '11 days' } } }).seen, '')
  eq('a prompt that opens with a numbered step has no intro: that step is the job and stays a step', JSON.stringify(mod.kbSuggestionSummary({ prompt: '1. Read the log\n2. Write it' }).steps) + mod.kbSuggestionSummary({ prompt: '1. Read the log\n2. Write it' }).what, '["Read the log","Write it"]Read the log')
  eq('a one-line prompt has a job and no steps', JSON.stringify(mod.kbSuggestionSummary({ prompt: 'Do one thing.' })), '{"what":"Do one thing.","why":"","seen":"","steps":[],"numbered":false,"extra":0}')
  eq('unnumbered lines are a plain list', mod.kbSuggestionSummary({ prompt: 'Intro\nfirst\nsecond' }).numbered, false)
  eq('no prompt, no proof: an empty summary, never a throw', JSON.stringify(mod.kbSuggestionSummary({ name: 'x' })) + JSON.stringify(mod.kbSuggestionSummary(null)), '{"what":"","why":"","seen":"","steps":[],"numbered":false,"extra":0}'.repeat(2))
  const long = mod.kbSuggestionSummary({ prompt: 'A'.repeat(300) + '\n' + Array.from({ length: 20 }, (_, i) => (i + 1) + '. step ' + (i + 1)).join('\n') })
  eq('a very long job is cut with an ellipsis', Array.from(long.what).length + long.what.slice(-1), '200…')
  eq('twelve steps at most, the others are counted', long.steps.length + '/' + long.extra, '12/8')
}
for (const k of ['chip', 'add', 'discard', 'what', 'why', 'when', 'more', 'less', 'steps', 'extra', 'seen', 'how', 'safe', 'editfull', 'added', 'title']) {
  eq('suggestion string tasks.sug.' + k + ' exists in English and in French', typeof table['tasks.sug.' + k] === 'object' && table['tasks.sug.' + k].en.length > 0 && table['tasks.sug.' + k].kybernos.length > 0, true)
}
eq('the old row strings are gone (nothing reads them)', table['tasks.sug.by'] === undefined && table['tasks.sug.edit'] === undefined, true)
{
  const t = { id: 'st-1', name: 'N', prompt: 'P', schedule: { mode: 'cron', cron: '0 8 * * *', tz: 'UTC' }, runsOn: 'local', active: true, approvals: 'auto', nextRun: 'x', lastRun: 'y', history: [{ at: 'z' }], trigger: { type: 'webhook', hookId: 'hk_aaaaaaaaaaaa', secret: 'SECRET0123456789' }, pendingFires: ['an event'] }
  const exported = JSON.stringify(mod.kbExportTask(t))
  eq('the export never holds the webhook secret', exported.indexOf('SECRET0123456789') < 0 && exported.indexOf('hk_aaaaaaaaaaaa') < 0, true)
  eq('...nor the history, the id or queued events', ['history', 'st-1', 'an event', 'nextRun'].every((x) => exported.indexOf(x) < 0), true)
  eq('...but the whole definition', JSON.stringify(Object.keys(JSON.parse(exported))), '["name","prompt","schedule","runsOn","active","approvals"]')
  const c = mod.kbCloneDefinition(t, 'N copy')
  eq('a clone is created paused (an active one ran the same work twice)', c.active, false)
  eq('...with the same schedule, zone and approvals', JSON.stringify(c.schedule) + c.approvals, '{"mode":"cron","cron":"0 8 * * *","tz":"UTC"}auto')
  eq('...and no webhook, id or history', JSON.stringify(c).indexOf('SECRET') < 0 && c.id === undefined && c.history === undefined, true)
  eq('a webhook-only automation clones as webhook-only', mod.kbCloneDefinition({ prompt: 'p', schedule: { mode: 'webhook', tz: 'UTC' } }, 'c').schedule.mode, 'webhook')
}
eq('a server message is translated', mod.kbTaskError('that date is in the past', en) + ' | ' + mod.kbTaskError('that date is in the past', fr), 'That date is in the past. | Cette date est déjà passée.')
eq('an unknown message is shown as it is', mod.kbTaskError('some other message', en), 'some other message')
eq('a prototype key is not a message', mod.kbTaskError('constructor', en), 'constructor')

eq('code view: a cron trigger carries the automation\x27s zone', mod.kbTaskTriggerCode({ mode: 'cron', cron: '0 8 * * 1', tz: 'America/New_York' }), '  trigger: schedule({ cron: "0 8 * * 1", tz: "America/New_York" }),')
eq('code view: a one-time trigger is a date (it printed cron: "")', mod.kbTaskTriggerCode({ mode: 'once', at: '2027-01-01T09:00', tz: 'UTC' }), '  trigger: once({ at: "2027-01-01T09:00", tz: "UTC" }),')
eq('code view: a webhook-only trigger', mod.kbTaskTriggerCode({ mode: 'webhook' }), '  trigger: webhook(),')
eq('code view: quotes in a value cannot break the line', mod.kbTaskTriggerCode({ mode: 'cron', cron: 'a"b', tz: 'UTC' }).includes('\\"'), true)

/* ── What the list shows, and the trigger on two lines ───────────────────── */
eq('loading: nothing answered yet', mod.kbListState(null, null), 'loading')
eq('the host could not answer: the reason, not "create your first automation"', mod.kbListState(null, 'Session expired'), 'error')
eq('an answered empty list is empty', mod.kbListState([], null), 'empty')
eq('a list holding only invalid entries is empty', mod.kbListState([null, 'x'], null), 'empty')
eq('a list with an automation', mod.kbListState([{ id: 'a' }], null), 'list')
eq('a later failed poll never hides a list that was loaded', mod.kbListState([{ id: 'a' }], 'HTTP 500'), 'list')
{
  const cronHook = mod.kbTriggerParts({ schedule: { mode: 'cron', cron: '0 9 * * 1-5' }, trigger: { type: 'webhook' } }, en)
  eq('schedule + webhook: the label is the schedule alone, the webhook is a second fact', cronHook.label + '|' + cronHook.hooked, 'Weekdays, 09:00|true')
  const only = mod.kbTriggerParts({ schedule: { mode: 'webhook' }, trigger: { type: 'webhook' } }, en)
  eq('webhook-only: its label already says it, no second line', only.label + '|' + only.hooked, 'External webhook|false')
  eq('one-time without a webhook (the board\x27s own date style, never dd/mm)', /^One time \u00b7 Tue, Dec 15(, \d{4})? \u00b7 09:00$/.test(mod.kbTriggerParts({ schedule: { mode: 'once', at: '2026-12-15T09:00' } }, en, 'en').label), true)
  eq('no schedule at all does not throw', typeof mod.kbTriggerParts({}, en).label, 'string')
  // A5-25: the schedule's own clock names its zone as soon as it is not the person's.
  const kolkata = { schedule: { mode: 'cron', cron: '0 8 * * *', tz: 'Asia/Kolkata' } }
  eq('another zone: the words name it', mod.kbTriggerParts(kolkata, en, 'en', 'Europe/Paris').label, 'Every day, 08:00 (Kolkata)')
  eq('the person\x27s own zone is not repeated', mod.kbTriggerParts(kolkata, en, 'en', 'Asia/Kolkata').label, 'Every day, 08:00')
  eq('no zone known for the viewer: nothing is guessed', mod.kbTriggerParts(kolkata, en, 'en').label, 'Every day, 08:00')
  eq('a one-time date names its zone too', mod.kbTriggerParts({ schedule: { mode: 'once', at: '2026-12-15T09:00', tz: 'America/New_York' } }, en, 'en', 'Europe/Paris').label.endsWith(' (New York)'), true)
  // A5-09: whatever the words, the tooltip is the expression (and its zone) so nothing is hidden.
  eq('the tooltip of a schedule is its cron and its zone', mod.kbTriggerParts(kolkata, en, 'en', 'Europe/Paris').tip, '0 8 * * * \u00b7 Asia/Kolkata')
  eq('...a webhook has none', mod.kbTriggerParts({ schedule: { mode: 'webhook' } }, en).tip, '')
  eq('...nor a zone line when it is the person\x27s', mod.kbTriggerParts({ schedule: { mode: 'cron', cron: '0 */2 * * *', tz: 'Europe/Paris' } }, en, 'en', 'Europe/Paris').tip, '0 */2 * * *')
}
eq('a paused webhook test is explained', mod.kbTaskError('automation paused', en), 'Resume the automation before testing its webhook.')

/* ── V-19: « Edit → chat » opens the automation-creator skill with the definition ── */
{
  const t = { id: 'st-abc-123456', name: 'Weekly product report', prompt: '1. Collect the changes\n2. Summarise them', schedule: { mode: 'cron', cron: '0 8 * * 1', tz: 'Europe/Paris' }, approvals: 'auto', active: true, runsOn: 'local', nextRun: '2026-10-19T06:00:00.000Z', history: [{ at: '2026-10-12T06:00:00.000Z', sessionId: 's-1', status: 'fired' }], trigger: { type: 'webhook', hookId: 'hk_aaaaaaaaaaaa', secret: 'SECRET0123456789' } }
  const text = mod.kbEditChatText(t, en, 'en')
  eq('it names the skill, so the chat starts the interview the same way « Create » does', text.startsWith('Skill automation-creator'), true)
  eq('...it says this is an edit and not a new automation', /do not create a new one/.test(text), true)
  eq('...it carries the id the script needs', text.indexOf('st-abc-123456') >= 0, true)
  eq('...the name, the words of the schedule and the cron with its zone', text.indexOf('Weekly product report') >= 0 && text.indexOf('Every Monday, 08:00') >= 0 && text.indexOf('0 8 * * 1') >= 0 && text.indexOf('Europe/Paris') >= 0, true)
  eq('...the approvals and the prompt, and no line about notifications (nothing reads one)', text.indexOf('Always allow') >= 0 && text.indexOf('Notifications') < 0 && text.indexOf('1. Collect the changes\n2. Summarise them') >= 0, true)
  eq('...never the webhook secret, the hook id or the history', text.indexOf('SECRET0123456789') < 0 && text.indexOf('hk_aaaaaaaaaaaa') < 0 && text.indexOf('s-1') < 0, true)
  eq('...it ends where the person types what to change', text.endsWith(en('tasks.edit.chat.ask')), true)
  eq('a one-time and a webhook-only automation say what they are', mod.kbEditChatText({ id: 'a', name: 'N', prompt: 'p', schedule: { mode: 'once', at: '2026-12-15T09:00', tz: 'UTC' } }, en, 'en').indexOf('2026-12-15T09:00') >= 0 && mod.kbEditChatText({ id: 'a', name: 'N', prompt: 'p', schedule: { mode: 'webhook' } }, en, 'en').indexOf('External webhook') >= 0, true)
  eq('an automation with nothing but an id does not throw', typeof mod.kbEditChatText({ id: 'a' }, en, 'en'), 'string')
  eq('in French, through the dictionary', mod.kbEditChatText(t, fr, 'fr').startsWith('Skill automation-creator'), true)
  eq('V-18: the line under the name says how it runs (an automation has no team of its own to name)', mod.kbTaskWho({ approvals: 'ask' }, en) + '|' + mod.kbTaskWho({ approvals: 'auto' }, en), 'Ask me first|Always allow')
}
{
  const keys = ['tasks.trigger.plushook', 'tasks.delete.title', 'tasks.delete.body', 'tasks.delete', 'tasks.deleted', 'tasks.load.error.title', 'tasks.loading', 'tasks.retry', 'tasks.preset.webhook', 'tasks.webhook.hint', 'tasks.hook.regen.title', 'tasks.hook.regen.body', 'tasks.hook.revoke.title', 'tasks.hook.revoke.body', 'tasks.hook.regen', 'tasks.hook.revokeBtn', 'tasks.cancel', 'tasks.err.paused']
  const missing = keys.filter((k) => table[k] === undefined || !table[k].en || !table[k].kybernos)
  eq('every translation key of the delete, confirm, state and webhook screens exists in both languages', missing.join(',') || 'none', 'none')
  eq('the delete text names the automation', en('tasks.delete.title').replace('{name}', 'Quarterly board deck'), 'Delete \u201cQuarterly board deck\u201d?')
}

/* ── Every key the page uses exists, in both languages ───────────────────── */
{
  const keys = new Set(Object.values(mod.KB_TASK_ERRORS))
  for (const k of ['tasks.weekdays8', 'tasks.everyday8', 'tasks.every.minute', 'tasks.every.minutes', 'tasks.every.hour', 'tasks.every.hour.at', 'tasks.every.hours', 'tasks.every.hours.at', 'tasks.every.dow', 'tasks.every.month', 'tasks.edit.chat', 'tasks.edit.chat.ask', 'tasks.edit.chat.act', 'tasks.edit.chat.aria', 'tasks.err.frequent', 'tasks.time', 'tasks.prompt.max', 'tasks.cron', 'tasks.onetime', 'tasks.trigger.webhook', 'tasks.ask', 'tasks.auto', 'tasks.name.placeholder', 'tasks.timezone', 'tasks.row.toggle', 'tasks.row.fav', 'tasks.row.unfav', 'tasks.row.clone', 'tasks.row.export', 'tasks.row.delete']) keys.add(k)
  const missing = [...keys].filter((k) => table[k] === undefined || typeof table[k].en !== 'string' || table[k].en === '' || typeof table[k].kybernos !== 'string' || table[k].kybernos === '')
  eq('every translation key of the new code exists in both languages', missing.join(',') || 'none', 'none')
  const unreferenced = Object.keys(table).filter((k) => /^tasks\.(filter\.fromchat|origin\.(chat|template)|waiting|newautomation|desc|new|approvals|pausednodate|none|fire\.now|monday8|friday16|status\.(awaiting|ok|failed|paused)|runs\.(title|count|logs|model|steps)|journal\.(who|approvals\.none))$/.test(k))
  eq('keys proved dead are gone', unreferenced.join(',') || 'none', 'none')
  // The files are flat, one `"key": "text",` per line: JSON.parse keeps the last of two equal keys without a word, so the raw lines are counted.
  const dups = {}
  for (const lang of ['fr', 'en']) for (const line of readFileSync(I18N_DIR + '/' + lang + '.json', 'utf8').split('\n')) { const t = /^\s+"(tasks\.[A-Za-z0-9_.]+)":/.exec(line); if (t !== null) dups[lang + ': ' + t[1]] = (dups[lang + ': ' + t[1]] || 0) + 1 }
  eq('no tasks.* key is defined twice (the second silently won)', Object.keys(dups).filter((k) => dups[k] > 1).join(',') || 'none', 'none')
  eq('...and the raw files were read (a key counted once, in each language)', Object.keys(dups).length >= 100 && Object.values(dups).every((n) => n >= 1), true)
}

/* ── The page itself uses the helpers (static checks on the source) ──────── */
{
  const page = src.slice(src.indexOf('const KbTaskModal = '), src.indexOf('const ScheduledTasksPage = ') + 200000)
  eq('no hard-coded Europe/Paris in the page', page.indexOf('Europe/Paris') < 0, true)
  eq('the webhook URL goes through the API base, not a fixed path', page.indexOf("'/kybernos/hooks") < 0 && page.indexOf("kbApiBase() + '/hooks?hook='") >= 0, true)
  eq('the export goes through kbExportTask', page.indexOf('JSON.stringify(kbExportTask(t), null, 2)') >= 0 && page.indexOf('JSON.stringify(t, null, 2)') < 0, true)
  eq('the clone goes through kbCloneDefinition', page.indexOf('kbCloneDefinition(t, nom)') >= 0, true)
  eq('the French placeholder is gone from the page', page.indexOf("placeholder: 'Rapport hebdo") < 0, true)
  eq('the list is filtered through kbTasksList', page.indexOf('const list = kbTasksList(tasks)') >= 0, true)
  // Three confirmed delete paths: the page's detail button, the page's more menu and the row's quick trash.
  const askDeleteCalls = page.split('\n').filter((l) => /askDelete\(/.test(l))
  const inDeleteHandler = (l) => /askDelete\(/.test(l) && /(?:onClick|run):/.test(l) && /(?:detail-delete|action-delete)/.test(l)
  eq('an automation can be deleted from the row, the detail button and the page menu, always through the confirmation', askDeleteCalls.length === 3 && askDeleteCalls.every(inDeleteHandler) && page.indexOf('KbConfirm, {') >= 0 && page.indexOf('await act(\'delete\', id)') >= 0, true)
  eq('...and askDelete opens KbConfirm instead of deleting directly', /const askDelete = \(id, name, core\) => setConfirm\(\{/.test(page) && /onConfirm: async \(\) => \{ await act\('delete', id\)/.test(page), true)
  // (the Team tab has its own confirmation, for retiring: it is in its own block, tested by test-team-automations-client.mjs)
  eq('the confirmation is rendered by the list view AND by the page of an automation', (page.replace(/\n    \/\/ <kbta-block>[\s\S]*?\n    \/\/ <\/kbta-block>\n/, '').match(/h\(KbConfirm, \{/g) || []).length === 2, true)
  eq('regenerating and revoking a webhook ask first', page.indexOf('tasks.hook.regen.title') >= 0 && page.indexOf('tasks.hook.revoke.title') >= 0 && page.indexOf('onClick: genHook }, kbt(\'tasks.hook.regen\')') < 0 && page.indexOf('onClick: revokeHook }') < 0, true)
  eq('the list has a loading state and an error state with a retry', page.indexOf('kbaSkeleton()') >= 0 && page.indexOf('kbaLoadError()') >= 0 && page.indexOf('tasks-retry') >= 0, true)
  eq('the form offers a webhook-only choice and opens the webhook tab after saving it', page.indexOf('pr.id === \'webhook\'') >= 0 && page.indexOf('openWebhookOf') >= 0, true)
  eq('a failed run shows its reason, in the run pane', page.indexOf('className: \'kbrn-xerr\'') >= 0 && page.indexOf('KbRunsPane, {') >= 0, true)
  eq('the confirmation closes on Escape without closing what is behind it', /KbConfirm = [\s\S]{0,700}e\.key === \'Escape\'\) \{ e\.stopPropagation\(\)/.test(page), true)
  eq('the on/off switches (list, detail, cards) are reachable with the keyboard', (src.match(/className: 'kba-toggle'[^\n]*tabIndex: 0/g) || []).length, 3)
  // A5-10: no date of the page is written by a hard-coded locale; they all go through kbWhenOf (the board's formatter) or the helpers above.
  const tasksPage = src.slice(src.indexOf('const kbScheduleLabel = '), src.indexOf('const KB_MOCK_SKILLS = '))
  eq('no hard-coded en-GB in the page of the Automations', tasksPage.indexOf('en-GB') < 0 && tasksPage.indexOf('const kbWhenOf = (iso) =>') >= 0 && tasksPage.indexOf('kbBoardWhen(ms, Date.now(), kbMachineTz(), kbBoardLocale())') >= 0, true)
  eq('the cadence chips, the List and the detail read the schedule with the page\x27s language and the person\x27s zone', (tasksPage.match(/kbTriggerParts\(t, kbt, (kbBoardLocale\(\)|locale), (kbMachineTz\(\)|zone)\)/g) || []).length >= 3, true)
  // V-18: one column declaration for the header and the rows.
  eq('the header and the rows of the List share ONE column declaration', (src.match(/\n\.kba-rowbtn,\.kba-rowhead\{display:grid;grid-template-columns:/g) || []).length === 1 && /\n\.kba-row(head|btn)\{[^}]*grid-template-columns/.test(src) === false, true)
  eq('the header is built once for the skeleton and the list', (page.match(/kbaListHead\(\)/g) || []).length === 2, true)
  eq('the row actions come after the name button and are not nested in it', page.indexOf("className: 'kba-rowbtn'") < page.indexOf("className: 'kba-lacts'") && page.indexOf("className: 'kba-lacts'") < page.indexOf("role: 'switch', 'aria-checked': a.active"), true)
  // V-19: Edit in chat from the row and from the page of an automation, through the channel « Create » uses.
  eq('« Edit in chat » is on the row and, in the « more » menu, on the page of an automation', page.indexOf("'data-kb': 'action-edit-chat'") >= 0 && page.indexOf("kb: 'detail-edit-chat'") >= 0 && page.indexOf("'data-kb': 'detail-more'") >= 0 && (page.match(/editInChat\(/g) || []).length >= 2, true)
  eq('...it opens the chat the way « Create » does (kbStartChatText) and falls back to the form', /const editInChat = \(t\) => \{\s*try \{ kbStartChatText\(kbEditChatText\(t, kbt, kbBoardLocale\(\)\)\) \} catch \(e\) \{ setModal\(t\) \}/.test(page), true)
  eq('...and the row\x27s button is named for its row', page.indexOf("kbt('tasks.edit.chat.aria').replace('{name}', () => a.name)") >= 0, true)
  // A5-21: a screen-reader list of controls must tell the rows apart: every control of a row carries the automation's name.
  {
    const rowBlock = page.slice(page.indexOf("className: 'kba-rowline'"), page.indexOf("className: 'kba-rowline'") + 6000)
    const named = (call) => rowBlock.indexOf(call + ".replace('{name}', () => a.name)") >= 0
    eq('the row names its switch, clone, export and delete controls for the automation', named("kbt('tasks.row.toggle')") && named("kbt('tasks.row.clone')") && named("kbt('tasks.row.export')") && named("kbt('tasks.row.delete')"), true)
    eq('...and its favourite star, whichever way it points', named("kbt(auFavOf(a) === true ? 'tasks.row.unfav' : 'tasks.row.fav')"), true)
    for (const k of ['toggle', 'fav', 'unfav', 'clone', 'export', 'delete']) eq('tasks.row.' + k + ' says where the name goes, in both languages', en('tasks.row.' + k).includes('{name}') && fr('tasks.row.' + k).includes('{name}'), true)
    eq('the generic labels are no longer the accessible names of a row control', !/'aria-label': kbt\('(tasks\.toggle\.aria|tasks\.delete|kbui\.action\.clone|kbui\.action\.export)'\)/.test(rowBlock) && !/'aria-label': kbt\(auFavOf\(a\) === true \? 'kbui\.unfav' : 'kbui\.fav'\)/.test(rowBlock), true)
    eq('« Delete Weekly sales report » and « Enable Weekly sales report » read as a sentence', en('tasks.row.delete').replace('{name}', 'Weekly sales report') === 'Delete Weekly sales report' && en('tasks.row.toggle').replace('{name}', 'Weekly sales report') === 'Enable Weekly sales report', true)
    eq('the thin 1px focus ring of the icon buttons is the 2px ring of the other buttons', /\.kb-favbtn:focus-visible\{outline:2px solid/.test(src), true)
  }
  // A5-31: presets keep the time, a time field edits it, the prompt says where it stops.
  eq('a preset sets the days and keeps the time, and the form has a time field', page.indexOf('kbCronOnDays(cron, pr.days)') >= 0 && page.indexOf("type: 'time'") >= 0 && page.indexOf('kbCronAt(cron, Number(m[1]), Number(m[2]))') >= 0, true)
  eq('the prompt field shows a counter near its 8000 characters', page.indexOf("'data-kb': 'prompt-count'") >= 0 && page.indexOf('maxLength: 8000') >= 0, true)
}

// The sessions hook of the menu watcher is called at every render: called only when there are runs to look at, it changed the hook count between two renders and React took the whole menu down (found live, after the first run of an automation)
{
  const w = src.slice(src.indexOf('const useKbTasksWatch = '), src.indexOf('const useKbTasksWatch = ') + 3000)
  eq('the menu watcher calls the sessions hook unconditionally (the selector answers an empty string when there is nothing to look at)', /const runningKey = \(typeof uss === 'function'\)\n\s+\? uss\(\(st\) => \(pairs\.length === 0 \? '' : kbTasksRunningIds/.test(w) && !/typeof uss === 'function' && pairs\.length > 0/.test(w), true)
}

// The canvas styles that are light keep their character in a dark app: each has a dark twin read from the app's own scheme (the style « bp » is dark already, « auto » follows the app)
{
  const ids = ['nr', 'pp', 'sf', 'lg', 'at', 'jy', 'mx']
  eq('every light canvas style has a dark twin under data-kb-theme="dark", with all the colours the canvas reads', ids.every((id) => {
    const m = new RegExp('html\\[data-kb-theme="dark"\\] \\.kbfc-th-' + id + '\\{([^}]*)\\}').exec(src)
    return m !== null && ['--cv-bg', '--cv-dot', '--nd-bg', '--nd-line', '--nd-ink', '--nd-sub', '--wire', '--wire-dim', '--chip', '--lbl'].every((v) => m[1].indexOf(v + ':') >= 0)
  }), true)
}

console.log(fails === 0 ? '\nALL PASS' : '\n' + fails + ' FAILURES')
process.exit(fails === 0 ? 0 : 1)
