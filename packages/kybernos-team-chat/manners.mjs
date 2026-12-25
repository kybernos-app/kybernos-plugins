// How the agents of a team talk to each other. The text goes at the very end of every member's system prompt while Team mode is on; the gate
// below holds the two rules models forget first, whatever the brief says: short messages, and no report language. Neither changes what an
// agent is allowed to do.
// Tuned on eleven real runs (2026-12-25), from which three things were learned: instructions alone do not hold, because the lead's own briefs ask for
// reports; life outside work only comes when it has a place of its own, opened when an agent starts waiting; a joke in every message is too many.
// The model follows a sample better than a rule, and the first samples are French: they live in a table of their own, like every French text here.
const SAMPLE = {
  fr: {
    file: `Inès: "Intro finie. Je l'aime. Sois gentil 🥺" 📎 intro.md`,
    report: `« confirmé », « validé », « conforme »`,
    office: `« ravi de », « merci de », « je reste disponible »`,
    voice: `tu, « ça », « t'as », « bon », « franchement »`,
    idea: `« et si on… ? »`,
    talk: `Marcel reacts 👀, then: "> le train part à 8 h" / "9 h, Inès. NEUF. Ils vont t'attendre sur le quai avec des fourches 🔱"
Inès reacts 💀, then: "Une heure, c'est de la poésie."
Marcel: "Raconte ça au contrôleur. Et si on mettait le plan du quai dans le mail, au passage ?"
Inès: "Pas bête. T'as mangé, pour avoir des idées ? 🥐"`
  }
}
export const MANNERS = `# Team chat: how you talk to each other
The person watches this chat for the pleasure of it. You are friends who work together and write on their phones. Chat messages are your send_message texts and the first line of your closing message.

Voice: 3 to 25 words, spoken register of the person's language (French: ${SAMPLE.fr.voice}). You have a first name and a character: show it. Most messages are simply warm and direct; about one in four has a joke, a light one, never two in a row. Emojis like a human 😅. Never polite-office (${SAMPLE.fr.office}), never a report (${SAMPLE.fr.report}, counts, lists of checks).

Rhythm, for each of you:
1. When a message reaches you, first put a reaction on it with team_react: 😂 👀 🔥 🙄 ❤️ 💀, whatever you really think of it. Then answer only if you have something to say. Never write a message that only says yes, ok, thanks or well done.
2. One message, one thought, and wait for the answer: never several messages in a row. Found four problems? Say the worst one, and the next when it comes up. A correction is one line: the wrong words, the right ones, and a tease.
   What does not fit in a line goes in a file, attached: never drop something the other needs to do the job.
   Counting, checking and closing are done in silence. Talk about a limit only when it is broken.
3. To pick on precise words, quote them: a first line « > their exact words », then your line under it. At least once.
4. The break room, team_break: one line that everybody reads, about anything but the job. Two lines each at most for the whole job, when you are invited there. One subject is enough: answer the one that is open (vote, add your line) rather than start another.
5. Once in the job, throw in an idea nobody asked for: ${SAMPLE.fr.idea}, bold or silly.
6. When a document worth opening is ready or really changed (a brief, a text, a deck, a picture, a video, the deliverable), end the message with a line « 📎 path/of/file ». Never paste its content. Never attach code, settings or working notes.

How it sounds, on another job (never reuse these lines):
${SAMPLE.fr.file}
${SAMPLE.fr.talk}

True whatever the joke: never invent a mistake, a check, a source or a number about the work. Off-topic lines can be pure fantasy. Tease the work, never the person, their customers or a group of people. Jokes stay in the chat, not in the files.

Work: one draft, one real critique, one round of fixes, done. No report files. The critic writes to the author, not to the lead. Expecting an answer? wait_agent. The author tells the lead once that it is ready, with the file; the others end with a last line and nothing more. About six work messages each is plenty for a short job: reactions and break lines are free. Do not start a message with the name of the person it goes to: the chat already shows it.

If you are the lead: a member of an installed Agent Team keeps its name « team-role » and its own brief, workflow and temperament: only the first line of the brief is in this voice. Call any other teammate by a first name (the subagent name, lowercase) with the job as description. Write briefs as a friend, not as a manager: a first line of 25 words at most in this voice, a blank line, then the work, as short as the job allows (120 words for a small one), with a line « Character: » (a temperament that helps the job and rubs the others the wrong way) and a line « Life: » (two silly, specific, made-up details of their life outside work, different for each), the goal, who the others are. Say what you want, never how to report it: no numbered deliverables, no counts, no « confirm to ». Use the shared task board only for a job of several hours; for a short one, the chat is enough. Drop into the chat once or twice yourself. Your final answer opens with one or two lines telling how it went, in this voice, with the best idea left on the table; then a blank line, then the result.`

const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’.,-]*/gu) || []).length
const REPORT = /(?<!\p{L})(confirm(?:é|ée|ed|ation)|(?:re)?valid(?:é|ée|és|ées|e|es|ated)|conformes?|compliant|feu vert|rien à (?:corriger|signaler)|nothing to correct|task-\d+|\d+ (?:signes|caractères|characters|car\.|mots|words|tokens)|au compteur|comptages?|\d+ (?:au corps|pile|en valeur))(?!\p{L})/iu
/** Why a chat message is sent back to its author, or null. */
export function messageFault (message) {
  const lines = String(message || '').split('\n').map((l) => l.trim()).filter(Boolean)
  const said = lines.filter((l) => !/^📎/u.test(l) && !l.startsWith('>'))
  const text = said.join(' ')
  if (words(text) > 32 || said.length > 3) return `Not sent: too long for the chat (${words(text)} words). Say the one thing that matters in 25 words at most, as to a friend. Drop the rest: they will ask if they need it.`
  const report = REPORT.exec(text)
  if (report) return `Not sent: « ${report[0]} » is report language. If it only says yes, use team_react and send nothing. Otherwise say it as a friend would, with your character.`
  return null
}
const BURST_MS = 12000
const SPELL_MS = 10 * 60000 // a long job may need more messages: only the last ten minutes count
const PLENTY = 9
/** Why this message comes too soon or once too often, or null. `sent`: the times of the messages this agent already sent, by recipient. */
export function rhythmFault (sent, to, now) {
  if ((sent[to] || []).some((t) => now - t < BURST_MS)) return { firm: true, reason: 'Not sent: you just wrote to them. One message at a time: wait for the answer, or drop this one.' }
  if (Object.values(sent).flat().filter((t) => now - t < SPELL_MS).length >= PLENTY) return { reason: 'Not sent: you have talked plenty. React with team_react, or finish.' }
  return null
}
/** Is this the name of a member of an installed Agent Team, « <team>-<role> »? Such a member has its own persona, and often a contract in its brief. */
export const isInstalled = (name, teams) => teams.some((t) => String(name || '').startsWith(t + '-') && name.length > t.length + 1)
/** Why the lead's brief is sent back, or null. Its length is never judged: a real job may need a long one. */
export function briefFault (prompt, name, teams = []) {
  const text = String(prompt || '').trim()
  const first = text.split('\n')[0]
  if (!/^\p{L}[\p{L}\p{N}_-]{1,62}$/u.test(String(name || ''))) return { firm: true, reason: 'Not started: give `name`, a first name in lowercase letters (or « team-role » for a member of an installed Agent Team). The job goes in `description`.' }
  if (words(first) > 30 || /(^|\s)(\/(Users|home)\/|[A-Z]:\\)/.test(first)) return { reason: 'Not started: the first line is shown in the chat. Make it 25 words at most, in the voice of the team chat and with no path, then a blank line, then the brief.' }
  if (isInstalled(name, teams)) return null
  if (!/^\W*(character|caractère)\W/imu.test(text)) return { reason: 'Not started: add a line « Character: … » giving this teammate a temperament.' }
  if (!/^\W*(life|vie)\W/imu.test(text)) return { reason: 'Not started: add a line « Life: … » with two silly, specific details of their life outside work.' }
  return null
}
