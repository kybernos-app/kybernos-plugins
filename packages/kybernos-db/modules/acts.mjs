// Every gesture that changes several rows, whichever module it belongs to: those of the goods (supply-acts.mjs) and those of the money (finance-acts.mjs). The page, the approvals and the rights ask here.

import { MONEY_ACTS, isMoneyAct, moneyAct } from './finance-acts.mjs'
import { MONEY_WORDS } from './finance-words.mjs'
import * as supply from './supply-acts.mjs'
import * as words from './supply-words.mjs'

export const ACTS = Object.freeze({ ...supply.ACTS, ...MONEY_ACTS })
export const ACT_WORDS = Object.freeze({ ...words.ACT_WORDS, ...MONEY_WORDS })
export const isAct = (op) => typeof op === 'string' && Object.hasOwn(ACTS, op)
export const act = (db, about, by, sign) => (isMoneyAct(about?.op) ? moneyAct : supply.act)(db, about, by, sign)
