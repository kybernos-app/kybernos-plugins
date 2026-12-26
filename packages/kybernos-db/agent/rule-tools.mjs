// The one thing an agent does with the business rules (modules/rules.mjs): write a draft. A person reads it on the screens of the app and switches it on; no tool does.

import { APP_SUBJECTS } from '../core/business-rules.mjs'

const TEXT = (text) => [{ type: 'text', text }]
const MISSING = {
  effect: 'what must happen (block it, ask for the approval, do something)', case: 'in which case', words: 'some words were not understood', search: 'a rule cannot look something up outside yet: leave that part out', ask: 'no agent changes deals: a rule that asks first would never serve there',
}

export const ruleTool = (rules, signer) => ({
  name: 'rule_draft',
  description: 'Writes a draft of a business rule for one of the business apps, from one sentence: « If a deal is over 2,000 €, schedule a call », « Block a price if the margin is under 30% », « If Kaby lowers a price by 15% or more, ask for my approval », « Never share our costs with a customer ». '
    + 'Use it when the user asks for a rule, an automatic step or a limit in one of these apps. The rule does nothing until the user reads it in the app (Rules) and switches it on: tell them so. One case and one consequence per rule.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      app: { type: 'string', enum: Object.keys(APP_SUBJECTS), description: 'products, crm (deals, companies, contacts), helpdesk (tickets), sales (orders), properties (properties, sales, lettings), alm (bugs, test results), knowledge (articles), creative (creations, assets), appointments (appointments), people (time off), website (pages), blog (articles), forms (answers, forms), shop (orders, products), purchases (purchase orders), inventory (lots, stock counts, products), manufacturing (work orders, declarations), quality (checks, issues, lots), maintenance (repairs and planned care), pos (tickets and days of the till, products), invoicing (invoices, invoices to pay, payments), expenses (expenses), bank (transactions), books (months), project-work (projects, tasks), time (hours), leave (time off), payroll (payroll lines), contracts (contracts), recruiting (applications), discussions (channels), calls (calls), resources (resources), fleet (what a vehicle needs), events (registrations, events), courses (enrolments, courses), or skills (what may be installed).' },
      phrase: { type: 'string', description: 'The rule in one sentence, in the language of the user: the case, a comma, what happens.' },
      lang: { type: 'string', enum: ['en', 'fr'], description: 'The language of the sentence.' },
    },
    required: ['app', 'phrase'],
  },
  output: {
    schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    render: (args, v) => TEXT(v.ok === true
      ? 'Draft kept: “' + v.title + '”. It reads: ' + v.says + (v.meets === null ? '' : ' Records it holds for today: ' + v.meets + '.') + ' It does nothing yet: the user switches it on in the app, under Rules.'
      : 'No draft: ' + String(v.message) + (v.missing === undefined ? '' : '. Missing: ' + v.missing.map((m) => MISSING[m] ?? m).join('; ') + (v.unread?.length ? ' (' + v.unread.join(', ') + ')' : ''))),
  },
  async execute (args, exec) { return rules.draft(args !== null && typeof args === 'object' ? args : {}, signer(exec)) },
})
