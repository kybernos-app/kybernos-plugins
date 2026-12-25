// kybernos-db — the agent's gestures on the ALM module (modules/alm.mjs): starting a test run, seeing where it stands, reserving work, giving a verdict, and carrying a fix campaign.
// The records themselves (cases, plans, bugs, versions…) are written with the ordinary db_* tools. These five are what a table cannot do alone: they write several records at once.

import { CAMPAIGN_STATES, VERDICTS, claim, moveCampaign, openCampaign, recordResult, runProgress, startRun } from '../modules/alm.mjs'
import { makeSigner } from './signer.mjs'

export const ALM_NAMES = ['alm_run_start', 'alm_run_progress', 'alm_claim', 'alm_result', 'alm_campaign']
const BY = 'agent'
const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const DB = { type: 'string', description: 'The id of the database (db_list). Leave it out when there is only one.' }
const ID = (description) => ({ type: 'string', description })
const IDS = (description) => ({ type: 'array', items: { type: 'string' }, description })

/** The name a reservation is kept under: the agent's, and the end of its session so two agents of one name stay two. */
export const whoOf = (sign) => {
  const name = sign.agent?.name ?? sign.agent?.id ?? 'agent'
  return sign.session === undefined ? name : name + ' (' + sign.session.slice(-6) + ')'
}

export function almTools (service, ports = {}) {
  const signer = typeof ports.signer === 'function' ? ports.signer : makeSigner()
  const tool = (name, description, properties, required, act) => ({
    name,
    description,
    parameters: { type: 'object', additionalProperties: false, required, properties: { db: DB, ...properties } },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (args, v) => [{ type: 'text', text: v.ok ? JSON.stringify(v) : 'Not done: ' + v.error + (v.detail ? ' — ' + v.detail : '') }],
    },
    async execute (args, exec) {
      const { db: id, ...a } = plain(args) ? args : {}
      const t = service.resolve(id)
      if (!t.ok) return { ok: false, error: t.code, detail: t.message }
      if (t.db.published === true) return { ok: false, error: 'published', detail: 'This app is published: its records are written in the web app.' }
      const sign = signer(exec)
      const r = act(t.db, a, whoOf(sign), sign)
      if (r.ok) return r
      const { code, message, ...rest } = r
      return { ...rest, error: code, detail: message }
    },
  })
  return [
    tool('alm_run_start', 'Starts a test run on one version: copies the cases of its plans, and takes over the results already known for that same version and platform, so nothing is played twice. Cases blocked, changed or just fixed are played again. Answers how many cases are left to play.',
      { title: { type: 'string' }, version: ID('The record id of the version tested (alm_version).'), plans: IDS('Record ids of test plans.'), cases: IDS('Record ids of extra test cases.'), platform: { type: 'string', enum: ['web', 'desktop', 'android', 'ios'] }, environment: { type: 'string' }, commits: { type: 'string', description: 'The exact commits, one repository a line.' }, again: { type: 'boolean', description: 'Play every case again. Only when the person asked for it.' } },
      ['title', 'version'], (db, a, who, sign) => startRun(db, a, BY, sign)),
    tool('alm_run_progress', 'Where a test run stands: cases passed, failed, blocked, left, bugs found and fixed, and the scenarios still to play with who has reserved them.', { run: ID('The record id of the run.') }, ['run'], (db, a) => runProgress(db, a.run)),
    tool('alm_claim', 'Reserves work before starting it, so two agents never do the same: a scenario of a run, or a fix campaign. Refused when another agent has it: take something else. It ends by itself; reserve again to keep it, or release it.',
      { run: ID('The record id of the run.'), scenario: { type: ['string', 'null'], description: 'The record id of the scenario in that run; null for the cases without one.' }, campaign: ID('The record id of a fix campaign, instead of a run.'), hours: { type: 'number', description: 'Up to 24, 2 by default.' }, release: { type: 'boolean' } },
      [], (db, a, who, sign) => claim(db, a, who, BY, sign)),
    tool('alm_result', 'Gives the verdict of one case of a run, with its evidence. A failure joins the open bugs that cover the case, or reopens one said fixed; `needs_bug` asks you to add a bug and link the case. A fixed bug whose cases all pass becomes verified.',
      { result: ID('The record id of the result (test_result).'), verdict: { type: 'string', enum: [...VERDICTS] }, evidence: { type: 'string', description: 'What was seen, or what blocks.' }, bugs: IDS('Record ids of bugs this shows.') },
      ['result', 'verdict', 'evidence'], (db, a, who, sign) => recordResult(db, a, who, BY, sign)),
    tool('alm_campaign', 'Opens a fix campaign (title, version, bugs) or moves one (campaign, status), and its bugs with it: fixed (needs the commits), to_verify (merged and installed for testing), released (every bug verified), stopped.',
      { title: { type: 'string' }, version: ID('The version aimed at (alm_version).'), bugs: IDS('Record ids of the bugs to fix.'), campaign: ID('The record id of the campaign to move.'), status: { type: 'string', enum: [...CAMPAIGN_STATES] }, fix: { type: 'string', description: 'The commits that fix it.' } },
      [], (db, a, who, sign) => (a.campaign === undefined ? openCampaign : moveCampaign)(db, a, who, BY, sign)),
  ]
}
