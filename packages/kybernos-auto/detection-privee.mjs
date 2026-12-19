// What counts as a person's private data when no #privacy note says so (owner, 2026-12-19: « the user will not think of the tag »).
// Read on this computer, with plain rules, before anything leaves it. A data item counts by itself (an IBAN, a phone number, a birth date);
// a subject (an illness, a payslip, a tax) counts only beside a sign that it is about somebody: « my diabetes », « Mrs Example has asthma »,
// not « how does asthma start? ». This holds messages by default, so it must not hold everyday ones. A #privacy note keeps the wider reading
// (routing.mjs, `categoriesPrivees`). Rules do not see a name alone: a local model would (see docs/dev/private-data.md).
// Pure: no file, no network, no clock. Tested by test-private-data.mjs.

/** Lower case, no accent, straight apostrophes, the same length as the text when it is composed: the signs of a name are read beside it. */
const norm = (t) => String(t === undefined || t === null ? '' : t).normalize('NFC').replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[’‘]/g, "'").replace(/[^\x00-\x7f]/g, (c) => { const d = c.normalize('NFD')[0]; return d.length === 1 ? d : c }).toLowerCase()

// A pattern made of named ones: « %DATE% » stands for DATE. Written as patterns, not strings: these are words to look for, never words to show.
const avec = (re, parts) => new RegExp(re.source.replace(/%([A-Z]+)%/g, (_, k) => parts[k].source), re.flags)

const MOIS = /(?:janv(?:ier)?|fevr?(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?|jan(?:uary)?|feb(?:ruary)?|march|april|may|june?|july?|aug(?:ust)?|september|october|november|december)\.?/
// A date of the last hundred years or so: nobody alive was born before.
const AN = /(?:19|20)\d{2}/
const DATE = avec(/(?:\d{1,2}(?:er|st|nd|rd|th)?[\/. -]\d{1,2}[\/. -](?:%AN%|\d{2})\b|%AN%-\d{2}-\d{2}|\d{1,2}(?:er|st|nd|rd|th)? (?:of )?%MOIS%,? %AN%|%MOIS% \d{1,2}(?:st|nd|rd|th)?,? %AN%)/, { AN, MOIS })
const NAISSANCE = avec(/\b(?:nee? (?:le )?|born (?:on )?|date de naissance|date of birth|d\.?o\.?b\.?|birth ?date|ddn)\s*(?:est|is)?\s*[:=]?\s*(?:le |the )?%DATE%/, { DATE })

const TEL = /(?<![\w.,/-])(?:(?:\+|00)33[ .-]?(?:\(0\))?[ .-]?[1-9](?:[ .-]?\d{2}){4}|0[1-9](?:[ .-]?\d{2}){4}|(?:\+|00)(?!33)\d{1,3}(?:[ .-]?\(?\d{2,4}\)?){2,4}|(?:\+?1[ .-]?)?\(\d{3}\) ?\d{3}[ .-]\d{4}|(?:\+?1[ .-])?\d{3}[.-]\d{3}[.-]\d{4})(?![\w/-]|[.,]\d)/
// A number and a street. « 2 routes », « 1 place de parking » or « 3 cours » are no address: those words need a postal code close by.
const RUE = /\b\d{1,4} ?(?:bis|ter|quater)?,? (?:rue|avenue|av\.|boulevard|bd\.?|blvd|allee|impasse|quai|chemin (?:du|des?|de la|d')|residence|lotissement|faubourg)(?: [a-z'-]{2,}){1,}/
const RUE_POSTE = /\b\d{1,4} ?(?:bis|ter)?,? (?:place|route|cours|square|passage|villa|hameau|lieu-dit)\b.{0,60}\b\d{5}\b/
const STREET = /\b\d{1,5} (?:[a-z][a-z'.-]+ ){1,3}(?:street|avenue|road|lane|drive|boulevard|court|terrace|crescent)\b(?! (?:view|lights?|map|names?|apps?))/
const STREET_COURT = /\b\d{1,5} (?:[A-Z][A-Za-z'.-]+ ){1,3}(?:St|Ave|Rd|Ln|Dr|Blvd|Ct)\b/

const IBAN = /\b[a-z]{2}\d{2}(?: ?[a-z0-9]{4}){2,7}(?: ?[a-z0-9]{1,4})?\b/g
const ibanValide = (brut) => {
  const s = brut.replace(/ /g, '')
  if (s.length < 15 || s.length > 34) return false
  let r = 0
  for (const c of s.slice(4) + s.slice(0, 4)) { const v = c >= 'a' && c <= 'z' ? String(c.charCodeAt(0) - 87) : c; for (const d of v) r = (r * 10 + Number(d)) % 97 }
  return r === 1
}
/** A valid IBAN in the text: the words after it may read as part of it, so the shorter readings are tried too. */
const aIban = (t) => {
  for (const m of t.matchAll(IBAN)) {
    const s = m[0].replace(/ /g, '')
    for (let n = Math.min(34, s.length); n >= 15; n--) if (ibanValide(s.slice(0, n))) return true
  }
  return false
}
const CARTE = /(?<![\d.,-])(?:\d[ -]?){12,18}\d(?![\d]|[.,]\d)/g
const luhn = (s) => { let n = 0; for (let i = 0; i < s.length; i++) { let d = Number(s[s.length - 1 - i]); if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 } n += d } return n % 10 === 0 }
const aCarte = (t) => { for (const m of t.matchAll(CARTE)) { const s = m[0].replace(/\D/g, ''); if (/^(?:4|5[1-5]|2[2-7]|3[4-7]|6)/.test(s) && luhn(s)) return true } return false }
const SECU_FR = /(?<!\d)[12] ?\d{2} ?(?:0[1-9]|1[0-2]|[2-9]\d) ?(?:\d{2}|2a|2b) ?\d{3} ?\d{3} ?\d{2}(?!\d)/
const SECU_US = /\b(?:ssn|social security)\b.{0,20}(?<!\d)\d{3}-?\d{2}-?\d{4}(?!\d)/

// Subjects. Each needs a sign of a person close by.
const MALADIE = /(?:malad(?:e|ie)s?|diabet\w*|cancer\w*|tumeurs?|tumou?rs?|hypertendue?s?|hypertension|asthm\w*|epilep\w*|alzheimer|parkinson|vih|hiv|seropositi\w*|sida|hepatite\w*|hepatitis|avc|stroke|infarctus|heart attack|chimio\w*|chemotherapy|insulin\w*|metformin\w*|enceinte|grossesse|pregnan\w*|fausse couche|miscarriage|depressi\w*|depression|bipolaire|bipolar|schizophren\w*|burn[- ]?out|autis\w*|allergi\w*|allergy|leucemie|leukemia|sclerose|sclerosis|covid\w*|dialyse|dialysis|handicape?e?s?|disabled|addiction|alcoolique|alcoholic|arret maladie|arret de travail|sick leave|hospitalise\w*|hospitali[sz]ed|opere\w*|surgery|diagnosed|diagnosti(?:que|quee|c medical)|ordonnance|prescription|antecedents?|symptom\w*|anorexi\w*|endometrio\w*|insuffisance (?:renale|cardiaque))/
const SANTE = avec(/\b%MALADIE%\b/g, { MALADIE })
const PAIE = /\b(?:fiches? de paie|bulletins? de (?:salaire|paie)|payslips?|pay slips?|salaires?|salary|licencie\w*|licenciement|avertissement disciplinaire)\b/g
const PIECE = /\b(?:carte d'?identite|piece d'?identite|id card|identity card|passeport|passport|permis de conduire|driving licen[cs]e|carte vitale|numero de secu(?:rite sociale)?|social security number|iban|rib|releve d'?identite bancaire|coordonnees bancaires|bank details|releve de compte|bank statement|numero fiscal|avis d'?imposition|declaration d'?impots?|tax return|dossiers? medica(?:l|ux)|medical records?)\b/g
const CATEGORIE_PIECE = [['bank', /iban|rib|banc|bank|compte/], ['social', /vitale|secu|social/], ['tax', /fiscal|impo|tax/], ['health', /medica/], ['identity', /./]]

const PROCHE = /(?:pere|mere|parents?|maman|papa|mari|femme|epouse|epoux|conjointe?|compagne|compagnon|fils|fille|enfants?|bebe|freres?|soeurs?|grand-(?:pere|mere)|oncle|tante|cousine?|neveu|niece|patiente?s?|cliente?s?|salarie\w*|employe\w*|collegue|collaborat\w*|voisine?|locataire|candidate?|eleve|etudiante?|stagiaire|father|mother|mom|mum|dad|husband|wife|partner|son|daughter|kids?|child|baby|brother|sister|uncle|aunt|cousin|nephew|grandfather|grandmother|patients?|clients?|employees?|coworkers?|colleague|neighbou?r|tenant|student|boss)/
const POSS = /(?:mon|ma|mes|ton|ta|tes|son|sa|ses|notre|nos|votre|vos|leurs?|my|your|his|her|our|their)/
// « my father », « notre salariée », « a 54-year-old patient », « le patient de la chambre 12 ».
const PERSONNE = avec(/(?:\b|(?=,))(?:%POSS% (?:\w+ )?%PROCHE%|(?:patiente?|homme|femme|man|woman|patient)(?:,)? (?:de |aged |agee? de )?\d{1,3}(?: ans| years)?|\d{1,3}[- ]years?[- ]old|, \d{1,3} ans\b|nee? en (?:19|20)\d{2}|born in (?:19|20)\d{2}|(?:le|la|cette|ce|the|this) patiente? (?:de la chambre|in room|en chambre))\b/g, { POSS, PROCHE })
// « Mme Exemple », « Dr. Paul », or two words with a capital that are no organisation.
const TITRE = /(?<![\p{L}])(?:M\.|Mme|Mlle|Monsieur|Madame|Dr\.?|Docteur|Mr\.?|Mrs\.?|Ms\.?|Miss)\s+\p{Lu}[\p{L}'-]+/gu
const DEUX_NOMS = /(?<![\p{L}])(\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)?)\s+(\p{Lu}(?:\p{Ll}+|\p{Lu}+)(?:[-']\p{Lu}\p{Ll}+)?)(?![\p{L}])/gu
const PAS_UN_NOM = /^(?:World|United|National|American|European|Union|University|Universite|Institut\w*|Health|Hospital|Hopital|Organi[sz]ation|Foundation|Fondation|Association|Centre|Center|College|Ministere|Ministry|Department|Service|Google|Microsoft|Apple|Amazon|Visual|Open|New|North|South|West|East|Saint|Type|Word|Excel|Power|Mac|Windows|Red|Black|Blue|White|Green|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|June|July|August|September|October|November|December|Janvier|Fevrier|Mars|Avril|Mai|Juin|Juillet|Aout|Septembre|Octobre|Novembre|Decembre|The|This|What|How|Why|When|Where|Write|Explain|List|Give|Make|Create|Summari[sz]e|Is|Are|Can|Does|Une?|Le|La|Les|Des|Du|De|En|Sur|Pour|Ecris|Explique|Liste|Donne|Fais|Resume|Quels?|Quelles?|Comment|Pourquoi|Est|Act|Law|Code|Loi|Plan|Report|Rapport|Study|Etude|Day|Journee|Ligue|Croix|Cross|Society|Societe|Parkinson|Alzheimer|Crohn)$/
/** Where the text shows a person: [start, end] of each sign. */
const personnes = (brut, t) => {
  const out = []
  const original = String(brut).normalize('NFC').replace(/[’‘]/g, "'")
  for (const m of t.matchAll(PERSONNE)) out.push([m.index, m.index + m[0].length])
  for (const m of original.matchAll(TITRE)) out.push([m.index, m.index + m[0].length])
  for (const m of original.matchAll(DEUX_NOMS)) if (!PAS_UN_NOM.test(sansAccent(m[1])) && !PAS_UN_NOM.test(sansAccent(m[2]))) out.push([m.index, m.index + m[0].length])
  return out
}
const sansAccent = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const PROCHE_MAX = 120
const pres = (signes, i, n) => signes.some(([a, b]) => a - (i + n) <= PROCHE_MAX && i - b <= PROCHE_MAX)
// The person about themselves: « j'ai un cancer », « je suis diabétique », « my asthma », « I have type 2 diabetes ».
const MOI_SANTE = avec(/\b(?:j'ai|je suis|j'etais|je souffre|(?:mon|ma|mes|my|i have|i've got|i am|i'm|i suffer from|i was)) (?:(?!cours|expose|article|projet|class|course|essay|paper|question|sur|about|chat|chien|cat|dog|plante|plant|code|ordinateur|serveur|server|pc|app|appli)[\w']+ ){0,3}%MALADIE%\b/, { MALADIE })
const ARTICLE = avec(/\b(?:%POSS%|cet?|cette|ces|this|these|ci-joint\w*|attached|voici|here is) (?:[\w'-]+ ){0,2}$/, { POSS })
const MDP = /\b(?:mot de passe|mdp|password|passcode|code pin|pin code|pwd)\b ?(?:wifi |du compte )?(?:est|is|:|=)+ ?["'«]? ?(?=\S*\d)(?=\S*[a-z])[^\s"'»]{6,}/

// « How do I read my tax return? », « is my passport valid in Japan? »: a question about the paper, with nobody in it and nothing of what it holds.
const QUESTION = /^(?:bonjour[,.! ]*|hello[,.! ]*|hi[,.! ]*)?(?:comment|quels?|quelles?|que|quoi|ou|quand|combien|pourquoi|est-ce|c'est quoi|a quoi|puis-je|how|what|which|where|when|why|is|are|can|do|does|should)\b[^\n]{0,160}\?\s*$|^[^\n]{0,80}\best-(?:il|elle) (?:valable|valide|obligatoire|necessaire)\b[^\n]{0,80}\?\s*$/

/** The kinds of private data a message holds, read by the default rules: [] for an everyday message. `prives` is the person's own list. */
export const detecterPrivees = (texte, prives = []) => {
  const t = norm(texte)
  const out = new Set()
  if (t.trim() === '') return []
  for (const p of Array.isArray(prives) ? prives : []) { const w = norm(p).trim(); if (w.length >= 2 && t.indexOf(w) >= 0) out.add('list') }
  if (aIban(t) || aCarte(t)) out.add('bank')
  if (SECU_FR.test(t) || SECU_US.test(t)) out.add('social')
  if (NAISSANCE.test(t)) out.add('identity')
  if (TEL.test(t) || RUE.test(t) || RUE_POSTE.test(t) || STREET.test(t) || STREET_COURT.test(String(texte))) out.add('contact')
  if (MDP.test(t)) out.add('password')
  const signes = personnes(texte, t)
  if (MOI_SANTE.test(t)) out.add('health')
  for (const m of t.matchAll(SANTE)) if (pres(signes, m.index, m[0].length) || (out.has('identity') && pres([[t.search(NAISSANCE), t.search(NAISSANCE) + 20]], m.index, m[0].length))) out.add('health')
  const question = QUESTION.test(t.trim())
  for (const m of t.matchAll(PAIE)) if (pres(signes, m.index, m[0].length) || !question && ARTICLE.test(t.slice(Math.max(0, m.index - 40), m.index))) out.add('payslip')
  for (const m of t.matchAll(PIECE)) {
    if (!pres(signes, m.index, m[0].length) && (question || !ARTICLE.test(t.slice(Math.max(0, m.index - 40), m.index)))) continue
    out.add(CATEGORIE_PIECE.find(([, r]) => r.test(m[0]))[0])
  }
  return Array.from(out)
}
