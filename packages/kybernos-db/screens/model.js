/* kybernos-db screens: the app as the screens read it, and the way back to the host.
   The screens change plain rows in memory; `sync()` finds what changed and writes it, one call at a time, so an undo is one more change. */
const MIN = 6e4, NOW = Date.now(), DAY = 1440;
const day = n => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const DT = {}, APPS = {}, PEOPLE = [], BYKEY = {};
const QS = new URLSearchParams(location.search), DB = QS.get('db') || '', LANG = QS.get('lang') === 'fr' ? 'fr' : 'en';
/* what an app draws its own way (see listBody in app.js) */
/* `hold[table](changes, go)`: asked before records change, [[record, values]]; true when a question is on screen, whose answer runs `go` */
const PARTS = { moved: {}, hold: {}, list: {}, top: {}, below: {}, page: {}, tail: {}, field: {}, after: [], calc: [] };
PARTS.wide = Object.assign({}, PARTS.wide, { test_run: { status: 148, agent: 134, '%progress': 112, '%failed': 64, version: 160 } });
const kt = (fr, en) => LANG === 'fr' ? fr : en;
const host = name => { try { const f = parent !== window && parent[name]; return typeof f === 'function' ? f : null; } catch { return null; } };
async function api(method, path, body) {
  try {
    const r = await fetch('/kybernos-db' + path, { method, cache: 'no-store', credentials: 'same-origin', ...(body === undefined ? {} : body instanceof Blob ? { headers: { 'content-type': 'application/octet-stream' }, body } : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    const d = await r.json().catch(() => null); return d && typeof d.ok === 'boolean' ? d : { ok: false, error: 'network' };
  } catch { return { ok: false, error: 'network' }; }
}
const qs = o => '?' + new URLSearchParams({ db: DB, ...o });

/* what each table of the ALM is called, and how its record is laid out: main (two columns), then sections (title in English, open or not, columns) */
const W = 'half';
const LAY = {
  test_run: { en: 'Test Run', fr: 'Recette', icon: 'circle-play', main: [['title', 'project', 'version'], ['status', 'platform', '%progress', '%failed']], secs: [['Plans', 1, [['plans']]], ['Dates', 1, [['started_on'], ['ended_on']]], ['Environment', 0, [['environment'], ['commits']]], ['Notes', 0, [['notes']]]], cols: ['status', '%progress', '%failed', 'agent', 'version'], std: ['title', 'status', 'version', 'platform'], sort: 'started_on', done: ['done'], by: 'version', act: ['running', 'done', 'Finish', 'Terminer', 'Reopen', 'Rouvrir'] },
  bug: { en: 'Bug', fr: 'Bug', icon: 'bug', main: [['title', 'project', 'seen_in', 'found_in'], ['status', 'severity', 'nature', 'decision']], secs: [['Details', 1, [['summary'], ['description']]], ['Evidence', 1, [['evidence'], ['files']]], ['Test cases', 1, [['cases']]], ['Fix', 0, [['fix'], ['decision_note', 'notes']]]], cols: ['status', 'severity', 'seen_in'], std: ['title', 'status', 'severity', 'seen_in'], done: ['verified', 'released', 'duplicate', 'not_reproducible'], by: 'severity', act: ['open', 'verified', 'Verify', 'Vérifier', 'Reopen', 'Rouvrir'] },
  test_plan: { en: 'Test Plan', fr: 'Plan de test', icon: 'clipboard-list', main: [['title', 'project'], ['milestone']], secs: [['Scenarios', 1, [['scenarios']]], ['Extra cases', 0, [['cases']]], ['Notes', 0, [['notes']]]], cols: ['milestone', 'project'], std: ['title', 'project', 'milestone'] },
  test_scenario: { en: 'Test Scenario', fr: 'Scénario', icon: 'route', main: [['title'], ['project', '%cases']], secs: [['Description', 1, [['description']]]], cols: ['%cases', 'project'], std: ['title', 'project'] },
  test_case: { en: 'Test Case', fr: 'Cas de test', icon: 'clipboard-check', status: '%verdict', main: [['title', 'scenario', 'platforms'], ['%verdict', 'priority', 'level', 'state']], secs: [['Steps', 1, [['action'], ['expected']]], ['Proof', 0, [['proof'], ['condition']]], ['More', 0, [['source', 'position'], ['notes']]]], cols: ['%verdict', 'priority', 'state', 'scenario'], std: ['title', '%verdict', 'priority', 'scenario'], done: ['passed'], by: 'priority' },
  test_result: { en: 'Test Result', fr: 'Résultat', icon: 'list-checks', status: 'verdict', main: [['title', 'run', 'case'], ['verdict', 'tester', 'played_at']], secs: [['Evidence', 1, [['evidence']]], ['Bugs', 1, [['bugs']]], ['Reservation', 0, [['claimed_by', 'reused_from'], ['claimed_from', 'claimed_until']]]], cols: ['verdict', 'run', 'tester', 'played_at'], std: ['title', 'verdict', 'run'], done: ['passed'], by: 'tester' },
  fix_campaign: { en: 'Fix Campaign', fr: 'Campagne de correctifs', icon: 'wrench', main: [['title', 'project'], ['status', 'version', 'claimed_by']], secs: [['Reservation', 0, [['claimed_from'], ['claimed_until']]], ['Notes', 0, [['notes']]]], cols: ['status', 'version', 'claimed_by'], std: ['title', 'status', 'version'], done: ['released', 'stopped'] },
  worktree: { en: 'Worktree', fr: 'Worktree', icon: 'git-branch', main: [['title', 'campaign'], ['status', 'repository', 'branch']], secs: [['Commits', 1, [['base_commit'], ['last_commit']]]], cols: ['status', 'repository', 'branch', 'campaign'], std: ['title', 'status', 'repository'], done: ['merged', 'removed'] },
  alm_version: { en: 'Version', fr: 'Version', icon: 'package', main: [['title', 'project', '%bugs'], ['status', 'due_date', 'released_on']], secs: [['Notes', 0, [['notes']]]], cols: ['status', '%bugs', 'due_date', 'project'], std: ['title', 'status', 'project'], done: ['released'] },
  milestone: { en: 'Milestone', fr: 'Jalon', icon: 'milestone', main: [['title', 'project', 'version'], ['status', 'due_date']], secs: [['Conditions', 1, [['conditions']]]], cols: ['status', 'due_date', 'version'], std: ['title', 'project', 'status'], grp: 'project', done: ['reached', 'dropped'] },
  delivery: { en: 'Delivery', fr: 'Livraison', icon: 'rocket', main: [['title', 'version', 'repository'], ['environment', 'installed_on', 'commit']], secs: [['Notes', 0, [['notes']]]], cols: ['version', 'environment', 'repository', 'installed_on'], std: ['title', 'version'] },
  improvement: { en: 'Improvement', fr: 'Amélioration', icon: 'lightbulb', main: [['title', 'project', 'area'], ['status', 'effort', 'risk']], secs: [['Benefit', 1, [['benefit']]], ['Notes', 0, [['notes']]]], cols: ['status', 'area', 'effort', 'risk'], std: ['title', 'status', 'area'], done: ['done'], by: 'area' },
  case_proposal: { en: 'Case Proposal', fr: 'Proposition de cas', icon: 'message-square-plus', main: [['title', 'case'], ['status', 'kind']], secs: [['Proposal', 1, [['proposed'], ['rationale']]], ['Notes', 0, [['notes']]]], cols: ['status', 'kind', 'case'], std: ['title', 'status'], done: ['approved', 'rejected', 'integrated'] },
  handoff: { en: 'Handoff', fr: 'Relais', icon: 'arrow-right-left', main: [['title'], ['status', 'date']], secs: [['Work', 1, [['done', 'remaining'], ['next', 'constraints']]], ['Evidence', 0, [['evidence']]]], cols: ['status', 'date'], std: ['title', 'status'], done: ['done'] },
  knowledge_article: { en: 'Article', fr: 'Article', icon: 'book-open', main: [['title', 'topic'], ['status', 'audience']], secs: [['', 1, [['body']]]], cols: ['topic', 'status', 'audience'], std: ['title', 'topic', 'status'], done: ['published'], by: 'topic' },
  /* `never`: a field only the host writes. The page does not hold it, so a copy of a ticket never takes its chat along */
  support_ticket: { en: 'Ticket', fr: 'Ticket', icon: 'inbox', ref: 'number', never: ['chat_session'], main: [['title', 'contact', 'request_type'], ['status', 'priority', 'acting']], secs: [['', 1, [['answer', 'answer_source'], ['refund', 'angry', 'security']]], ['Resolution', 0, [['resolution']]]], cols: ['status', 'priority', 'acting', 'contact'], std: ['title', 'status', 'acting'], done: ['solved', 'closed'], by: 'request_type' },
  /* the same tables as the CRM's, the way the HelpDesk calls them and lays them out: `<app>:<table>` */
  'helpdesk:activity': { en: 'Interaction', fr: 'Interaction', plural: ['Interactions', 'Interactions'], icon: 'message-circle', status: 'type', main: [['contact', 'agent_name'], ['outcome', 'ticket']], secs: [['Details', 0, [['title', 'type', 'subject', 'summary'], ['day', 'direction', 'duration', 'body']]]], cols: ['type', 'outcome', 'ticket', 'contact'], std: [], sort: 'happened_at' },
  'helpdesk:contact': { noband: 1, en: 'Customer', fr: 'Client', plural: ['Customers', 'Clients'], icon: 'user', main: [['name_', 'company'], ['email', 'phone', 'city']], secs: [], cols: ['company', 'email', 'phone', 'city'], std: ['name_', 'email', 'phone'] },
  /* the week of an employee is written by the block of planning.js, not as a text */
  staff: { en: 'Employee', fr: 'Employé', icon: 'user', alone: 1, hide: ['hours'], view: 'planning', main: [['title', 'role', 'status'], ['email', 'phone', 'since']], secs: [['Introduction', 0, [['bio'], ['photo']]]], cols: ['role', 'status', 'phone'], std: ['title', 'role'], done: ['active'], sort: 'title' },
  time_off: { en: 'Time off', fr: 'Absence', icon: 'ban', main: [['title', 'staff', 'status'], ['date', 'until', 'period']], secs: [['Notes', 0, [['notes']]]], cols: ['staff', 'status', 'date', 'until'], std: ['staff', 'status'], done: ['ok'], by: 'staff', sort: 'date' },
  service: { en: 'Service', fr: 'Prestation', icon: 'layers', main: [['title', 'price', 'pay', 'cancel'], ['duration', 'buffer', 'place', 'status']], secs: [['Employees', 1, [['staff']]], ['Description', 1, [['description']]]], cols: ['status', 'price', 'duration', 'pay'], std: ['title', 'status'], done: ['live'], sort: 'title' },
  appointment: { en: 'Appointment', fr: 'Rendez-vous', icon: 'calendar-days', view: 'calendar', alone: 1, main: [['title', 'service', 'staff', 'status'], ['date', 'duration', 'time']], secs: [['Payment', 0, [['price', 'paid'], ['payment', 'source']]], ['Contact', 0, [['contact', 'email', 'phone'], ['address']]], ['Notes', 0, [['notes']]]], cols: ['status', 'date', 'time', 'service', 'staff'], std: ['title', 'status', 'staff'], done: ['done'], by: 'staff', sort: 'date' },
  /* the code of a page is written by the editor of publish.js, the questions of a form in the record of the form */
  site_page: { en: 'Page', fr: 'Page', icon: 'layout-dashboard', view: 'gallery', alone: 1, hide: ['html', 'css', 'js'], main: [['title', 'path', 'status'], ['menu', 'order']], secs: [['Search engines', 1, [['description']]]], cols: ['status', 'path', 'menu'], std: ['title', 'status'], done: ['live'], sort: 'title' },
  blog_post: { en: 'Article', fr: 'Article', icon: 'notepad-text', view: 'gallery', alone: 1, main: [['title', 'topic', 'author'], ['status', 'date']], secs: [['Article', 1, [['summary', 'body']]], ['Picture', 1, [['cover']]], ['Sources', 0, [['sources']]]], cols: ['status', 'topic', 'date', 'author'], std: ['title', 'status', 'topic'], done: ['live'], by: 'topic', sort: 'date' },
  form: { en: 'Form', fr: 'Formulaire', icon: 'clipboard-list', alone: 1, main: [['title', 'kind'], ['status', 'after']], secs: [['Words of the page', 0, [['intro'], ['thanks']]]], cols: ['status', 'kind', 'after'], std: ['title', 'status'], done: ['closed'], sort: 'title' },
  form_question: { en: 'Question', fr: 'Question', icon: 'type', main: [['title', 'form'], ['kind', 'must']], secs: [], cols: ['form', 'kind', 'must'], std: ['form'], sort: 'order' },
  form_answer: { en: 'Answer', fr: 'Réponse', icon: 'message-circle', alone: 1, main: [['title', 'form', 'status'], ['date', 'email', 'contact', 'score']], secs: [['Answers', 0, [['answers']]]], cols: ['form', 'status', 'date', 'email'], std: ['form', 'status'], done: ['seen'], by: 'form', sort: 'date' },
  'project-work:project': { en: 'Project', fr: 'Projet', icon: 'folder-kanban', alone: 1, hide: ['progress', 'responsible'], main: [['title', 'customer', 'owner'], ['status', 'health', 'start_date', 'end_date']], secs: [['Goal', 1, [['goal']]], ['Budget', 1, [['budget', 'currency'], ['spent']]]], cols: ['status', '%done', 'health', 'owner', 'end_date'], std: ['title', 'status', 'health'], done: ['done', 'cancelled'], by: 'owner', sort: 'end_date' },
  'project-work:project_task': { en: 'Task', fr: 'Tâche', icon: 'square-check-big', view: 'planning', alone: 1, main: [['title', 'project', 'parent'], ['status', 'staff', 'kaby']], secs: [['Dates and time', 1, [['start', 'hours'], ['due_date']]], ['It is done when', 1, [['done_when']]], ['What was done', 0, [['result']]]], cols: ['status', 'project', 'staff', 'due_date'], std: ['title', 'status', 'project'], done: ['done'], by: 'project', sort: 'due_date', act: ['in_progress', 'done', 'Finish', 'Terminer', 'Reopen', 'Rouvrir'] },
  time_entry: { en: 'Time entry', fr: 'Temps passé', plural: ['Time', 'Temps passés'], icon: 'gauge', main: [['title', 'staff', 'project', 'task'], ['date', 'hours', 'billable', 'status']], secs: [['Notes', 0, [['notes']]]], cols: ['staff', 'project', 'date', 'hours', 'status'], std: ['title', 'staff', 'status'], done: ['ok'], by: 'staff', sort: 'date', act: ['sent', 'ok', 'Approve', 'Valider', 'Reopen', 'Rouvrir'] },
  leave_move: { en: 'Leave move', fr: 'Mouvement', plural: ['Moves', 'Mouvements'], icon: 'arrow-right-left', status: 'nature', main: [['title', 'staff', 'time_off'], ['kind', 'nature', 'days', 'date']], secs: [], cols: ['staff', 'kind', 'nature', 'days', 'date'], std: ['staff', 'kind'], done: ['earned'], by: 'staff', sort: 'date' },
  closed_day: { en: 'Closed day', fr: 'Jour fermé', icon: 'calendar-days', main: [['title'], ['date']], secs: [], cols: ['date'], std: ['title'], sort: 'date' },
  pay_run: { en: 'Month', fr: 'Mois', plural: ['Months', 'Mois de paie'], icon: 'clipboard-list', alone: 1, main: [['title', 'month'], ['status', 'version', 'sent_on']], secs: [['Notes', 0, [['notes']]]], cols: ['status', 'month', 'version', 'sent_on'], std: ['title', 'status'], done: ['sent'], sort: 'month' },
  pay_item: { en: 'Pay item', fr: 'Élément de paie', plural: ['Items', 'Éléments'], icon: 'list', main: [['title', 'staff', 'run', 'kind'], ['quantity', 'unit', 'amount', 'status', 'origin']], secs: [], cols: ['staff', 'run', 'kind', 'quantity', 'amount', 'status'], std: ['staff', 'kind', 'status'], done: ['ready'], by: 'staff' },
  pay_code: { en: 'Code', fr: 'Code', plural: ['Payroll codes', 'Codes du logiciel'], icon: 'hash', status: 'kind', main: [['title'], ['kind']], secs: [], cols: ['kind'], std: ['title', 'kind'], sort: 'kind' },
  contract: { en: 'Contract', fr: 'Contrat', icon: 'scroll', alone: 1, main: [['title', 'party', 'kind', 'owner'], ['status', 'amount', 'contact']], secs: [['Length and way out', 1, [['start', 'end', 'renew'], ['notice', 'renew_months', 'act_by']]], ['Text', 0, [['body']]], ['Files', 0, [['document'], ['proof', 'signed_on']]]], cols: ['status', 'act_by', 'party', 'amount', 'kind'], std: ['title', 'status', 'kind'], done: ['active', 'ended'], by: 'kind', sort: 'act_by' },
  'contracts:signature_requests': { en: 'Signature', fr: 'Signature', icon: 'square-pen', hide: ['request_ref'], main: [['title', 'contract', 'signers'], ['status', 'sent_on', 'completed_on']], secs: [['Files', 1, [['document'], ['signed_document']]]], cols: ['status', 'contract', 'sent_on', 'completed_on'], std: ['title', 'status'], done: ['completed'], sort: 'sent_on' },
  job: { en: 'Job', fr: 'Poste', icon: 'megaphone', alone: 1, main: [['title', 'place', 'terms'], ['status', 'pay', 'owner']], secs: [['Advert', 1, [['ad']]], ['What we look for', 1, [['criteria']]]], cols: ['status', '%apps', 'place', 'owner'], std: ['title', 'status'], done: ['filled'], sort: 'title' },
  candidate: { en: 'Application', fr: 'Candidature', icon: 'user', view: 'kanban', alone: 1, hide: ['review'], main: [['title', 'job', 'source'], ['status', 'email', 'phone', 'date']], secs: [['Application', 1, [['cv'], ['summary']]], ['Request and answer', 0, [['ask'], ['answer']]], ['Kept until', 0, [['keep_until'], ['staff']]]], cols: ['status', 'job', 'source', 'date'], std: ['title', 'status', 'job'], done: ['hired', 'no'], by: 'job', sort: 'date' },
  vehicle: { en: 'Vehicle', fr: 'Véhicule', icon: 'truck', alone: 1, main: [['title', 'plate', 'kind', 'driver'], ['status', 'km', 'first', 'cost']], secs: [['Notes', 0, [['notes'], ['photo']]]], cols: ['status', 'plate', 'driver', 'km', 'cost'], std: ['title', 'status', 'kind'], done: ['on'], by: 'kind', sort: 'title' },
  vehicle_event: { en: 'Due item', fr: 'Échéance', plural: ['Due items and repairs', 'Échéances et réparations'], icon: 'wrench', alone: 1, main: [['title', 'vehicle', 'kind'], ['status', 'due_date', 'cost']], secs: [['On the day', 0, [['date', 'staff'], ['time']]], ['Notes', 0, [['notes'], ['file']]]], cols: ['status', 'vehicle', 'kind', 'due_date', 'cost'], std: ['title', 'status', 'vehicle'], done: ['done'], by: 'vehicle', sort: 'due_date', act: ['todo', 'done', 'Mark done', 'Marquer fait', 'Reopen', 'Rouvrir'] },
  vehicle_driver: { en: 'Driver', fr: 'Conducteur', plural: ['Who was driving', 'Qui conduisait'], icon: 'user', main: [['title', 'vehicle', 'staff'], ['from', 'until']], secs: [], cols: ['vehicle', 'staff', 'from', 'until'], std: ['vehicle', 'staff'], by: 'vehicle', sort: 'from' },
  resource: { en: 'Resource', fr: 'Ressource', icon: 'network', view: 'gallery', alone: 1, main: [['title', 'kind', 'place'], ['status', 'family', 'cost', 'link']], secs: [['What the agents may do', 1, [['order'], ['leave']]], ['Photo', 0, [['photo'], ['seen']]]], cols: ['status', 'kind', 'place', 'leave', 'seen'], std: ['title', 'status', 'family'], done: ['on'], by: 'family', sort: 'title' },
  resource_event: { en: 'Event', fr: 'Relevé', plural: ['What happened', 'Ce qui s’est passé'], icon: 'list', status: 'kind', main: [['title', 'resource', 'kind'], ['date', 'time', 'hours', 'cost']], secs: [['Notes', 0, [['notes'], ['file']]]], cols: ['kind', 'resource', 'date', 'hours', 'cost'], std: ['title', 'resource', 'kind'], done: ['use'], by: 'resource', sort: 'date' },
  event: { en: 'Event', fr: 'Évènement', icon: 'calendar-days', view: 'gallery', alone: 1, main: [['title', 'date', 'time', 'place'], ['status', 'seats', 'pay', 'price']], secs: [['Words of the page', 1, [['about', 'cover']]], ['Questions asked', 0, [['questions']]]], cols: ['status', 'date', '%taken', 'place', 'pay'], std: ['title', 'status'], done: ['done'], sort: 'date' },
  attendee: { en: 'Attendee', fr: 'Inscrit', icon: 'user', alone: 1, main: [['title', 'event', 'email', 'phone'], ['status', 'paid_on', 'entered', 'code']], secs: [['Answers', 0, [['answers'], ['contact']]]], cols: ['status', 'event', 'email', 'entered'], std: ['title', 'status', 'event'], done: ['in'], by: 'event', sort: 'title' },
  course: { en: 'Course', fr: 'Cours', plural: ['Courses', 'Cours'], icon: 'book-open', view: 'gallery', alone: 1, main: [['title', 'audience', 'must'], ['status', 'pass', 'valid']], secs: [['Introduction', 1, [['about'], ['cover']]]], cols: ['status', '%people', 'audience', 'must', 'valid'], std: ['title', 'status'], done: ['live'], sort: 'title' },
  lesson: { en: 'Lesson', fr: 'Leçon', icon: 'notepad-text', alone: 1, main: [['title', 'course'], ['order', 'minutes']], secs: [['Text', 1, [['body', 'media']]]], cols: ['course', 'order', 'minutes'], std: ['title', 'course'], by: 'course', sort: 'order' },
  quiz_question: { en: 'Question', fr: 'Question', icon: 'list-checks', alone: 1, main: [['title', 'course', 'choices'], ['order', 'answer', 'why']], secs: [], cols: ['course', 'order', 'answer'], std: ['title', 'course'], by: 'course', sort: 'order' },
  enrolment: { en: 'Enrolment', fr: 'Inscription', plural: ['Enrolments', 'Suivi'], icon: 'list-checks', alone: 1, hide: ['done'], main: [['title', 'course', 'staff', 'contact'], ['status', 'due_date', 'progress', 'score']], secs: [['Once passed', 0, [['passed_on'], ['expires']]]], cols: ['status', 'course', 'progress', 'due_date', 'expires'], std: ['title', 'status', 'course'], done: ['passed'], by: 'course', sort: 'due_date' },
  /* `never`: the chat of a channel or of a call is opened by the host alone (modules/record-chat.mjs) */
  channel: { en: 'Channel', fr: 'Canal', plural: ['Channels', 'Canaux'], icon: 'hash', never: ['chat_session'], main: [['title', 'about'], ['status', 'answers', 'project']], secs: [], cols: ['status', 'project', 'answers'], std: ['title', 'status'], done: ['open'], sort: 'title' },
  decision: { en: 'Decision', fr: 'Décision', icon: 'circle-check', main: [['title', 'channel'], ['who', 'date']], secs: [['Why', 1, [['why']]]], cols: ['channel', 'who', 'date'], std: ['title', 'channel'], by: 'channel', sort: 'date' },
  meeting: { en: 'Call', fr: 'Appel', icon: 'phone', view: 'gallery', alone: 1, never: ['chat_session'], main: [['title', 'kind', 'channel'], ['status', 'date', 'time', 'minutes']], secs: [['The guest', 1, [['guest', 'contact'], ['email', 'phone', 'link']]], ['Goal', 1, [['goal', 'points'], ['limits', 'report_as']]], ['What came out', 1, [['result', 'report'], ['found']]]], cols: ['status', 'kind', 'guest', 'date', 'result'], std: ['title', 'status', 'kind'], done: ['done'], by: 'kind', sort: 'date' },
  project: { en: 'Project', fr: 'Projet', icon: 'folder-kanban' },
  project_task: { en: 'Task', fr: 'Tâche', icon: 'square-check-big' },
};
const VERDICT = [['passed', 'Passed', 'Réussi', 'green'], ['failed', 'Failed', 'Échoué', 'red'], ['blocked', 'Blocked', 'Bloqué', 'amber'], ['not_run', 'Not run', 'Pas joué', 'gray']];
/* fields worked out from the other tables, never written */
const CALC = {
  test_run: [['progress', 'Played', 'Joués', 'Percent'], ['failed', 'Failed', 'Échecs', 'Int']],
  test_case: [['verdict', 'Last Verdict', kt('Dernier verdict', 'Last Verdict'), 'Select', VERDICT]],
  test_scenario: [['cases', 'Cases', 'Cas', 'Int']],
  alm_version: [['bugs', 'Open Bugs', 'Bugs ouverts', 'Int']],
};
const HUES = { amber: 'orange' }, hue = c => HUES[c] || c || 'gray';
const TYPE = { text: 'Data', longtext: 'Text', number: 'Int', money: 'Int', date: 'Date', checkbox: 'Check', choice: 'Select', multichoice: 'Multi', person: 'Data', url: 'Data', email: 'Data', phone: 'Data', attachment: 'Files' };
const VIEWS0 = {}; // the views the app holds, per table

function fieldOf(f) {
  const n = f.key === 'name' ? 'name_' : f.key, x = { n, k: f.key, l: f.label, t: f.type === 'relation' ? (f.many ? 'Links' : 'Link') : TYPE[f.type] || 'Data', req: f.required === true, ro: false };
  if (f.options) { const seen = new Set(); x.keys = {}; x.o = f.options.map(o => { let l = o.label; while (seen.has(l)) l += ' '; seen.add(l); x.keys[l] = o.key; return l; }); x.hues = Object.fromEntries(f.options.map((o, i) => [x.o[i], hue(o.color)])); } else x.o = f.to ? '@' + f.to : '';
  if (f.protection === 'secret') { x.ro = true; x.secret = true; }
  if (f.type === 'money') { x.money = f.currency; x.dec = f.precision ?? 2; }
  if (f.total) x.ro = true; // the sum of other records: the host works it out and refuses it typed
  return x;
}
/* one table as the screens want it; what the layout does not name goes in « More », so no field is ever out of reach */
function tableOf(o) {
  const L = LAY[APP.id + ':' + o.key] || LAY[o.key] || {}, name = kt(L.fr, L.en) || o.label, only = APP.only?.[o.key], kept = f => L.hide?.includes(f.key), all = o.fields.filter(f => !kept(f) && !L.never?.includes(f.key)).map(f => fieldOf(f.key === only?.[0] ? { ...f, options: f.options.filter(x => only[1].includes(x.key)) } : f)), get = n => all.find(f => f.n === n), title = o.title === 'name' ? 'name_' : o.title;
  (CALC[o.key] || []).forEach(([n, en, fr, t, opts]) => { const f = { n: '%' + n, k: '', l: kt(fr, en), t, ro: true, calc: true, o: '' }; if (opts) { f.o = opts.map(v => kt(v[2], v[1])); f.keys = Object.fromEntries(opts.map(v => [kt(v[2], v[1]), v[0]])); f.hues = Object.fromEntries(opts.map(v => [kt(v[2], v[1]), hue(v[3])])); } all.push(f); });
  /* `fixed`: only a gesture of the app changes it, or the host alone when the app says `host`. `auto`: the host fills it in when it is left blank. `unseen`: a column when somebody wants one, never a field of the form */
  all.forEach(f => { if (L.fixed?.includes(f.n)) f[L.host ? 'ro' : 'fix'] = true; if (L.fixed && f.calc && !L.host) f.fix = true; if (L.auto?.includes(f.n)) f.req = false; if (L.unseen?.includes(f.n)) f.hid = true; });
  const used = new Set(), out = [], put = cols => cols.forEach((c, i) => { if (i) out.push({ t: 'Column', n: 'col' + out.length }); c.forEach(n => { const f = get(n); if (f && !used.has(n)) { used.add(n); out.push(f); } }); });
  if (L.main) { put(L.main); L.secs.forEach(([en, open, cols]) => { if (!cols.flat().some(n => get(n) && !used.has(n))) return; out.push({ t: 'Section', l: T(en), fold: open ? 2 : 1, n: 'sec-' + en }); put(cols); }); }
  else { const short = all.filter(f => !['Text', 'Links', 'Files'].includes(f.t)), half = Math.ceil(short.length / 2); put([[title, ...short.slice(0, half).map(f => f.n)], short.slice(half).map(f => f.n)]); }
  const rest = all.filter(f => !used.has(f.n)); if (rest.length) { const lone = !L.main; out.push({ t: 'Section', l: kt('Plus', 'More'), fold: lone ? 2 : 1, n: 'sec-more' }); put([rest.filter((_, i) => !(i % 2)).map(f => f.n), rest.filter((_, i) => i % 2).map(f => f.n)]); }
  const status = L.status && get(L.status) ? L.status : get('status')?.t === 'Select' ? 'status' : all.find(f => f.t === 'Select')?.n || '', sf = status && get(status);
  const cols = (L.cols || [status, ...all.filter(f => f.n !== title && f.n !== status && !['Text', 'Links', 'Files'].includes(f.t)).slice(0, 3).map(f => f.n)]).filter(n => n && get(n));
  all.forEach(f => { f.list = f.n === title || cols.includes(f.n); f.std = (L.std || [title, status]).includes(f.n); });
  const lab = k => sf?.o.find(l => sf.keys[l] === k), d = { key: o.key, name, plural: L.plural ? kt(L.plural[1], L.plural[0]) : o.label, icon: L.icon || 'table-2', title, colors: sf?.hues || {}, status, fields: out, kept: o.fields.filter(kept).map(f => Object.assign(fieldOf(f), L.host && L.fixed?.includes(f.key) ? { ro: true } : {})), rows: [], cols, dcols: cols, dview: L.view || 'list', grp: get(L.grp) ? L.grp : '', off: [], flt: (L.flt || []).map(([n, op, k]) => [n, op, get(n)?.o.find(l => get(n).keys[l] === k)]).filter(f => f[2]), by: get(L.by) ? L.by : '', ref: get(L.ref || 'ref') ? L.ref || 'ref' : '', noid: !!L.noid, noband: !!L.noband, sort0: get(L.sort) ? L.sort : 'creation' };
  d.due = get('due_date') ? 'due_date' : '';
  d.done = L.done ? L.done.map(lab).filter(Boolean) : Object.keys(d.colors).filter(k => d.colors[k] === 'green');
  if (L.act && lab(L.act[0]) && lab(L.act[1])) d.act = { from: lab(L.act[0]), to: lab(L.act[1]), l: kt(L.act[3], L.act[2]), back: kt(L.act[5], L.act[4]) };
  return d;
}
const side = a => a.map(([l, i, to, sub], n) => ({ id: 'e' + n, l, i, to, sub: !!sub, off: false }));
/* the apps that have these screens: `?app=` says which one is shown. `side` is the menu, by table key; `tables` those the page reads when they are more than the menu names; `home()` the blocks of a home page
   nobody arranged, when they are not simply those of the tables */
const ALM_SIDE = [['test_run'], ['bug'], ['Tests', 'Tests', 'clipboard-list', ['test_plan', 'test_scenario', 'test_case', 'test_result']], ['Fixes', 'Correctifs', 'wrench', ['fix_campaign', 'worktree']], ['Releases', 'Versions', 'package', ['alm_version', 'milestone', 'delivery']], ['Follow-up', 'Suivi', 'inbox', ['improvement', 'case_proposal', 'handoff']], ['project'], ['Reports', 'Rapports', 'notepad-text', [['bug', 'severity', 'Bugs by Severity', 'Bugs par gravité'], ['test_case', '%verdict', 'Cases by Verdict', 'Cas par verdict'], ['bug', 'seen_in', 'Bugs by Version', 'Bugs par version']]]];
const SCREEN_APPS = {
  /* `band`: the ring of statuses stays above the lists (app.js), instead of the summary a person adds (dash.js) */
  alm: { name: 'ALM', band: 1, icon: 'flask-conical', color: 'var(--dsw-alias-state-success-primary,#2f9e44)', side: ALM_SIDE, tables: ['project', 'project_task'], rules: ['bug', 'test_result'] },
  knowledge: { name: kt('Connaissances', 'Knowledge'), band: 1, icon: 'book-open', color: '#0b7285', side: [['knowledge_article']], tables: [], rules: ['knowledge_article'],
    home: () => { const k = 'knowledge_article'; return [stdNum(k, ['published'], kt('Articles publiés', 'Published Articles')), stdNum(k, ['in_review'], kt('En relecture', 'In Review')), stdNum(k, ['draft'], kt('Brouillons', 'Drafts')), { t: 'list', dt: BYKEY[k].name, l: kt('Modifiés récemment', 'Recently Updated'), f: [], w: 4, n: 8 }]; } },
  /* `only`: the rows of a shared table this app is about. The CRM's timeline also holds tasks, notes and SMS; here an interaction is a call, an e-mail or a chat */
  helpdesk: { name: 'HelpDesk', icon: 'headset', color: '#d9480f', rules: ['support_ticket'], side: [['support_ticket'], ['activity'], ['contact']], tables: [], only: { activity: ['type', ['call', 'email', 'chat']] },
    home: () => [panelOf('approve'), panelOf('unanswered'), panelOf('alone'), panelOf('first'), panelOf('needs'), panelOf('channels'), panelOf('ideas'), panelOf('asks')] },
  creative: { name: 'Creative Studio', band: 1, icon: 'clapperboard', color: '#c2255c', tables: ['product'], rules: ['creation', 'creative_asset'],
    side: [['project'], ['creation'], ['creative_asset'], ['creation_export'], ['campaign'], ['Reports', 'Rapports', 'notepad-text', [['creation', 'status', 'Creations by Status', 'Créations par état'], ['creation', 'project', 'Creations by Project', 'Créations par projet'], ['creative_asset', 'rights', 'Assets by Rights', 'Assets par droits']]]],
    home: () => { const pics = k => BYKEY[k] && { t: 'gallery', dt: BYKEY[k].name, l: BYKEY[k].plural, f: [], n: 4 }; return [stdNum('creation', ['to_approve'], kt('À approuver', 'To approve')), stdNum('creation', ['changes_requested'], kt('À modifier', 'Changes requested')), stdNum('creation', ['in_progress'], kt('En cours', 'In progress')), stdNum('creative_asset', ['to_check'], kt('Droits à vérifier', 'Rights to check')), pics('project'), pics('creation')].filter(Boolean); } },
  products: { name: kt('Produits', 'Products'), icon: 'package', color: '#3364ea', tables: ['product_promo', 'product_combo', 'orders', 'order_line', 'contact'], rules: ['product'], side: [['product'], ['product_variant'], ['stock_move'], ['Reports', 'Rapports', 'notepad-text', [['product', 'category', 'Products by Category', 'Produits par catégorie'], ['product', '%level', 'Products by Stock Level', 'Produits par niveau de stock']]]],
    home: () => [panelOf('selling'), panelOf('stock_value'), panelOf('low'), panelOf('out'), panelOf('asks'), panelOf('ideas'), panelOf('restock'), panelOf('best')] },
  sales: { name: kt('Ventes', 'Sales'), icon: 'shopping-cart', color: '#0c8599', rules: ['orders'], tables: ['order_line', 'product', 'product_variant', 'stock_move', 'contact'], side: [['orders'], ['product_promo'], ['Reports', 'Rapports', 'notepad-text', [['orders', 'source', 'Orders by Source', 'Commandes par origine'], ['orders', 'contact', 'Orders by Customer', 'Commandes par client']]]],
    home: () => [panelOf('month'), panelOf('basket'), panelOf('new'), panelOf('late'), panelOf('asks'), panelOf('ideas'), panelOf('to_ship'), panelOf('weeks')] },
  properties: { name: kt('Agence immobilière', 'Real estate agency'), icon: 'building-2', color: '#9c4221', tables: ['contact'], rules: ['property', 'sales', 'lettings'], side: [['property'], ['sales'], ['lettings'], ['Reports', 'Rapports', 'notepad-text', [['property', 'district', 'Properties by District', 'Biens par quartier'], ['sales', 'source', 'Sales by Source', 'Ventes par origine']]]],
    home: () => [panelOf('for_sale'), panelOf('to_let'), panelOf('open_sales'), panelOf('offers'), panelOf('ideas'), panelOf('next'), panelOf('mandates'), panelOf('viewings')] },
};
SCREEN_APPS.people = { site: 1, name: kt('Équipe', 'People'), icon: 'users', color: '#7b3fa0', rules: ['time_off'], tables: ['service', 'appointment'], side: [['staff'], ['time_off']], home: () => ['here', 'offasked', 'offnext'].map(panelOf) };
SCREEN_APPS.appointments = { site: 1, name: kt('Rendez-vous', 'Appointments'), icon: 'calendar-days', color: '#0b7f75', rules: ['appointment'], tables: ['contact'], side: [['appointment'], ['service'], ['staff'], ['time_off'], ['Reports', 'Rapports', 'notepad-text', [['appointment', 'service', 'Appointments by Service', 'Rendez-vous par prestation'], ['appointment', 'staff', 'Appointments by Employee', 'Rendez-vous par employé']]]],
  home: () => ['ap7', 'apwait', 'apmonth', 'apmoney', 'apnext', 'offasked'].map(panelOf) };
/* the skills are files, not tables: skills.js reads them, makes the side and the home */
SCREEN_APPS.skills = { name: 'Skills', icon: 'book-open', color: '#7048e8', rules: ['skill'], tables: [], side: [], home: () => [] };
/* what waits for the person is held by the thread of kybernos-cloud, not by a table: approvals.js reads it, makes the side and the home */
SCREEN_APPS.approvals = { name: kt('À valider', 'To approve'), icon: 'shield-check', color: '#c2571a', tables: [], side: [], home: () => [] };
/* an agent stays a file of this computer: agents.js reads them from the page around */
SCREEN_APPS.agents = { name: kt('Agents IA', 'AI Agents'), icon: 'users', color: '#6741d9', tables: [], side: [], home: () => [] };
/* « Apps »: what the agents can use, from the routes of four bundles (apps.js) */
SCREEN_APPS.apps = { name: 'Apps', icon: 'grid-2x2', color: '#2f6f4f', tables: [], side: [], home: () => [] };
/* « Workspaces »: one place for each subject, read from the page around and the routes of kybernos-plugin (spaces.js) */
/* « Creations »: what Kaby makes, the dashboards and the documents (made.js) */
SCREEN_APPS.made = { name: 'Creations', icon: 'images', color: '#c2255c', tables: [], side: [], home: () => [] };
/* « AI Providers & Models »: who answers, with which model, at what price (provs.js) */
SCREEN_APPS.models = { name: 'AI Providers & Models', icon: 'cpu', color: '#3b5bdb', tables: [], side: [], home: () => [] };
SCREEN_APPS.spaces = { name: 'Workspaces', icon: 'folder', color: '#1971c2', tables: [], side: [], home: () => [] };
SCREEN_APPS.vault = { name: kt('Coffre', 'Vault'), icon: 'lock', color: 'var(--orange)', tables: [], side: [], home: () => [] };
SCREEN_APPS.computers = { name: kt('Cloud et ordinateurs', 'Cloud & Computers'), icon: 'server', color: 'var(--orange)', tables: [], side: [], home: () => [] };
/* the page of notes.html (notes.js), which reads the tables a note can name when the base has them */
SCREEN_APPS.notes = { name: 'Notes', icon: 'notepad-text', color: '#b07900', side: [['note'], ['note_board']], tables: ['contact', 'orders', 'order_line', 'product', 'support_ticket', 'project', 'property', 'knowledge_article'], home: () => [] };
/* the rules of the CRM, drawn inside the CRM's own page (kybernos-plugin/apps/crm): `solo`, one page without a menu */
SCREEN_APPS.website = { site: 1, name: kt('Site web', 'Website'), icon: 'layout-dashboard', color: '#0b7285', rules: ['site_page'], tables: ['form'], side: [['site_page']], home: () => ['pbpages', 'pbchg', 'pblist'].map(panelOf) };
SCREEN_APPS.blog = { site: 1, name: 'Blog', icon: 'notepad-text', color: '#c05621', rules: ['blog_post'], tables: [], side: [['blog_post'], ['Reports', 'Rapports', 'notepad-text', [['blog_post', 'topic', 'Articles by Topic', 'Articles par rubrique'], ['blog_post', 'author', 'Articles by Author', 'Articles par auteur']]]], home: () => ['pbrev', 'pbplan', 'pbarts', 'pbnext', 'pblast'].map(panelOf) };
SCREEN_APPS.forms = { site: 1, name: kt('Formulaires', 'Forms'), icon: 'clipboard-list', color: '#2b8a3e', rules: ['form_answer', 'form'], tables: ['form_question', 'contact'], side: [['form'], ['form_answer'], ['Reports', 'Rapports', 'notepad-text', [['form_answer', 'form', 'Answers by Form', 'Réponses par formulaire']]]], home: () => ['pbnew', 'pbopen', 'pbforms', 'pbans'].map(panelOf) };
SCREEN_APPS.shop = { site: 1, name: kt('Boutique', 'Online shop'), icon: 'shopping-cart', color: '#b52472', rules: ['orders', 'product'], tables: ['order_line', 'product_variant', 'stock_move', 'product_combo', 'contact'], side: [['orders'], ['product'], ['shop_delivery'], ['product_promo'], ['Reports', 'Rapports', 'notepad-text', [['orders', 'source', 'Orders by Source', 'Commandes par origine'], ['orders', 'delivery', 'Orders by Delivery Choice', 'Commandes par mode de remise']]]],
  home: () => ['shnew', 'shmonth', 'shon', 'low', 'shlast', 'shhow'].map(panelOf) };
/* the money (money.js and the files beside it): each of the four apps works alone, and reads what the others hold when they are there */
const moneyName = (en, fr) => [en, fr];
const MONEY_READ = ['payment', 'payment_part', 'bank_line', 'bank_account', 'contact', 'own_company', 'tax', 'period', 'invoice', 'invoice_line', 'supplier_invoice', 'supplier_invoice_line', 'expense', 'product', 'purchase_order', 'purchase_line', 'receipt_line', 'till_session', 'till_sale', 'till_line', 'till_payment', 'till_cash'], MONEY_SET = [...moneyName('Settings', 'Réglages'), 'wrench', ['own_company', 'tax']];
SCREEN_APPS.invoicing = { name: kt('Facturation', 'Invoicing'), icon: 'file', color: '#1f7a4d', rules: ['invoice', 'supplier_invoice'], tables: [...MONEY_READ, 'orders', 'order_line'], side: [['invoice'], ['subscription'], ['supplier_invoice'], ['payment'], ['contact'], ['Reports', 'Rapports', 'notepad-text', [['invoice', 'contact', 'Invoices by Customer', 'Factures par client'], ['supplier_invoice', 'category', 'Invoices to Pay by Category', 'Factures à payer par catégorie']]], MONEY_SET],
  home: () => ['mn_due', 'mn_late', 'mn_month', 'mn_owe', 'mn_todo', 'mn_age'].map(panelOf) };
SCREEN_APPS.expenses = { name: kt('Dépenses', 'Expenses'), icon: 'credit-card', color: '#b8501f', rules: ['expense'], tables: MONEY_READ, side: [['expense'], ['payment'], ['Reports', 'Rapports', 'notepad-text', [['expense', 'category', 'Expenses by Category', 'Dépenses par catégorie'], ['expense', 'who', 'Expenses by Person', 'Dépenses par personne']]], MONEY_SET],
  home: () => ['mn_ok', 'mn_back', 'mn_spent', 'mn_norec', 'mn_xtodo', 'mn_cat'].map(panelOf) };
SCREEN_APPS.bank = { name: kt('Banque', 'Bank'), icon: 'arrow-right-left', color: '#2458b8', rules: ['bank_line'], tables: MONEY_READ, side: [['bank_line'], ['bank_account'], ['payment'], MONEY_SET], home: () => ['mn_bal', 'mn_match', 'mn_in', 'mn_out', 'mn_first', 'mn_flow'].map(panelOf) };
SCREEN_APPS.books = { name: kt('TVA et comptable', 'VAT and accountant'), icon: 'book-open', color: '#6741a5', tables: MONEY_READ, side: [['period'], MONEY_SET], home: () => ['mn_vat', 'mn_col', 'mn_ded', 'mn_open', 'mn_miss', 'mn_vats'].map(panelOf) };
SCREEN_APPS.crm = { name: 'CRM', icon: 'user', color: '#0b7285', solo: 'rules', rules: ['deal', 'company', 'contact'], tables: ['contact'], side: [], home: () => [] };
/* `pages`: the pages of an app that are not a table, under the home page: [page, English, French, icon] */
Object.assign(SCREEN_APPS, {
  'project-work': { name: kt('Projets', 'Projects'), icon: 'folder-kanban', color: '#2860df', rules: ['project', 'project_task'], tables: ['staff', 'contact', 'time_entry', 'closed_day'], side: [['project'], ['project_task'], ['Reports', 'Rapports', 'notepad-text', [['project_task', 'staff', 'Tasks by Person', 'Tâches par personne'], ['project_task', 'project', 'Tasks by Project', 'Tâches par projet'], ['project', 'owner', 'Projects by Person', 'Projets par responsable']]]], home: () => ['pjopen', 'pjlate', 'pjreview', 'pjmoney', 'pjnext', 'pjlist'].map(panelOf) },
  time: { name: kt('Temps', 'Time'), icon: 'gauge', color: '#0b7f75', rules: ['time_entry'], tables: ['staff', 'project', 'project_task', 'time_off', 'closed_day'], pages: [['week', 'My week', 'Ma semaine', 'calendar-days']], side: [['time_entry'], ['Reports', 'Rapports', 'notepad-text', [['time_entry', 'project', 'Time by Project', 'Temps par projet'], ['time_entry', 'staff', 'Time by Employee', 'Temps par employé']]]], home: () => ['tmweek', 'tmwait', 'tmbill', 'tmmonth', 'tmsheets', 'tmproj'].map(panelOf) },
  leave: { name: kt('Congés', 'Time off'), icon: 'ban', color: '#7b3fa0', rules: ['time_off'], tables: ['appointment', 'service'], pages: [['balances', 'Balances', 'Soldes', 'layers']], side: [['time_off'], ['leave_move'], ['closed_day'], ['staff']], home: () => ['lvask', 'lvaway', 'lvnext', 'lvclosed', 'offasked', 'offnext', 'lvbal'].map(panelOf) },
  payroll: { name: kt('Paie', 'Payroll'), icon: 'credit-card', color: '#9a5b00', rules: ['pay_item'], tables: ['time_off', 'time_entry'], pages: [['month', 'The month', 'Relevé du mois', 'clipboard-list']], side: [['pay_item'], ['pay_run'], ['staff'], ['pay_code']], home: () => ['pymonth', 'pytodo', 'pyamount', 'pylist'].map(panelOf) },
});
Object.assign(SCREEN_APPS, {
  contracts: { name: kt('Contrats', 'Contracts'), icon: 'scroll', color: '#9042ab', rules: ['contract'], tables: ['contact', 'staff'], side: [['contract'], ['signature_requests'], ['Reports', 'Rapports', 'notepad-text', [['contract', 'kind', 'Contracts by Kind', 'Contrats par type'], ['contract', 'owner', 'Contracts by Person', 'Contrats par responsable']]]], home: () => ['ctact', 'ctact60', 'ctsign', 'ctcost', 'ctlist', 'ctsigns'].map(panelOf) },
  recruiting: { name: kt('Recrutement', 'Recruiting'), icon: 'megaphone', color: '#263aa6', rules: ['candidate'], tables: ['staff'], side: [['job'], ['candidate'], ['Reports', 'Rapports', 'notepad-text', [['candidate', 'source', 'Applications by Source', 'Candidatures par origine'], ['candidate', 'job', 'Applications by Job', 'Candidatures par poste']]]], home: () => ['rcopen', 'rcnew', 'rcmeet', 'rcold', 'rclist', 'rcjobs'].map(panelOf) },
  fleet: { name: kt('Flotte', 'Fleet'), icon: 'truck', color: '#007f82', rules: ['vehicle_event'], tables: ['staff'], side: [['vehicle'], ['vehicle_event'], ['vehicle_driver'], ['Reports', 'Rapports', 'notepad-text', [['vehicle_event', 'vehicle', 'Costs by Vehicle', 'Suivi par véhicule'], ['vehicle_event', 'kind', 'Due Items by Kind', 'Échéances par type']]]], home: () => ['flon', 'fldue', 'flfine', 'flcost', 'flnext', 'flcars'].map(panelOf) },
  resources: { name: kt('Ressources', 'Resources'), icon: 'network', color: '#1b6f8a', rules: ['resource'], tables: [], side: [['resource'], ['resource_event']], home: () => ['rson', 'rslost', 'rsuse', 'rscost', 'rslast', 'rslist'].map(panelOf) },
  events: { site: 1, name: kt('Évènements', 'Events'), icon: 'calendar-days', color: '#b52472', rules: ['event', 'attendee'], tables: ['contact'], pages: [['door', 'At the door', 'Entrée', 'scan-line']], side: [['event'], ['attendee'], ['Reports', 'Rapports', 'notepad-text', [['attendee', 'event', 'Attendees by Event', 'Inscrits par évènement']]]], home: () => ['evnext', 'evtaken', 'evpay', 'evwait', 'evlist', 'evlast'].map(panelOf) },
  courses: { name: kt('Cours', 'Courses'), icon: 'book-open', color: '#0f8a5f', rules: ['course', 'enrolment'], tables: ['staff', 'contact'], pages: [['team', 'Who has done what', 'Suivi de l’équipe', 'users'], ['learn', 'Follow a course', 'Suivre un cours', 'play']], side: [['course'], ['lesson'], ['quiz_question'], ['enrolment']], home: () => ['cslive', 'csgo', 'cslate', 'csend', 'cslist', 'csnext'].map(panelOf) },
  discussions: { name: kt('Discussions', 'Discussions'), icon: 'message-circle', color: '#a8620a', rules: ['channel'], tables: ['project', 'project_task'], side: [['channel'], ['decision']], home: () => ['dsopen', 'dspause', 'dslist', 'dsdone', 'dswork'].map(panelOf) },
  calls: { name: kt('Appels', 'Calls'), icon: 'phone', color: '#5b45c9', rules: ['meeting'], tables: ['contact'], side: [['meeting'], ['Reports', 'Rapports', 'notepad-text', [['meeting', 'result', 'Calls by Result', 'Appels par résultat'], ['meeting', 'kind', 'Calls by Kind', 'Appels par type']]]], home: () => ['clnow', 'clnext', 'clok', 'clrep', 'clsoon', 'clgoals'].map(panelOf) },
});
/* what they share is in supply.js, which works their figures out with the files of the host */
const SUPPLY_APPS = ['inventory', 'purchases', 'manufacturing', 'quality', 'maintenance', 'pos'];
{
  const STOCKED = ['product', 'product_variant', 'warehouse', 'stock_move', 'stock_lot', 'orders', 'order_line'], BOUGHT = ['purchase_order', 'purchase_line', 'receipt', 'receipt_line', 'product_supplier', 'contact'], MADE = ['bom', 'bom_line', 'bom_step', 'production', 'production_step', 'production_run', 'run_use', 'work_center', 'equipment', 'care_plan', 'care_job'], CHECKED = ['quality_point', 'quality_check', 'quality_issue'], reports = l => ['Reports', 'Rapports', 'notepad-text', l];
  const pageS = (en, fr, icon, id) => [en, fr, icon, 'page', id];
  const app = (id, fr, en, icon, color, side, tables, rules, home) => { SCREEN_APPS[id] = { name: kt(fr, en), icon, color, side, tables, rules, home: () => home.map(panelOf) }; };
  app('purchases', 'Achats', 'Purchases', 'truck', '#2862d9', [pageS('To Buy Again', 'À racheter', 'shopping-cart', 'rebuy'), ['purchase_order'], ['receipt'], ['contact'], ['product_supplier'], reports([['purchase_order', 'contact', 'Orders by Supplier', 'Commandes par fournisseur']])], [...STOCKED, ...BOUGHT, ...MADE, ...CHECKED], ['purchase_order'], ['s_in', 's_rebuy', 's_spent', 's_late', 'asks', 'ideas', 's_soon', 's_low']);
  app('inventory', 'Stock', 'Inventory', 'warehouse', '#0b7f75', [['product'], ['stock_lot'], ['stock_transfer'], ['stock_count'], ['stock_move'], ['warehouse'], reports([['stock_move', 'kind', 'Movements by Kind', 'Mouvements par type'], ['stock_lot', 'product', 'Lots by Product', 'Lots par produit']])], [...STOCKED, 'transfer_line', 'count_line', ...BOUGHT, ...MADE, ...CHECKED], ['stock_lot', 'stock_count'], ['s_value', 's_under', 's_expire', 's_road', 'asks', 'ideas', 's_low', 's_lots', 's_counts', 's_moves']);
  app('manufacturing', 'Fabrication', 'Manufacturing', 'layers', '#6741d9', [pageS('Workshop', 'Atelier', 'play', 'shopfloor'), pageS('To Make', 'À produire', 'list-checks', 'tomake'), ['production'], ['production_step'], ['bom'], ['work_center'], reports([['production', 'product', 'Work Orders by Product', 'Fabrications par produit']])], [...STOCKED, ...BOUGHT, ...MADE, ...CHECKED], ['production', 'production_run'], ['m_doing', 'm_ready', 'm_scrap', 'm_down', 'asks', 'ideas', 'm_next', 'm_load', 'm_cost']);
  app('quality', 'Qualité', 'Quality', 'shield-check', '#0c8599', [['quality_check'], ['quality_issue'], ['quality_point'], ['stock_lot'], reports([['quality_check', 'status', 'Checks by Result', 'Contrôles par résultat'], ['quality_issue', 'product', 'Issues by Product', 'Problèmes par produit']])], [...STOCKED, 'contact', 'receipt', ...MADE], ['quality_check', 'quality_issue'], ['q_todo', 'q_ok', 'q_blocked', 'q_open', 'asks', 'ideas', 'q_list', 'q_issues']);
  app('maintenance', 'Maintenance', 'Maintenance', 'wrench', '#c2571a', [['equipment'], ['care_job'], ['care_plan'], reports([['care_job', 'equipment', 'Jobs by Equipment', 'Interventions par équipement']])], ['work_center', 'production', 'production_step'], ['care_job'], ['c_down', 'c_late', 'c_spent', 'asks', 'ideas', 'c_next', 'c_all']);
  app('pos', 'Caisse', 'Point of Sale', 'store', '#c2255c', [pageS('Sell', 'Vendre', 'shopping-cart', 'sell'), ['till_sale'], pageS('My Day', 'Ma journée', 'gauge', 'tillday'), ['till_session'], reports([['till_sale', 'pay', 'Tickets by Payment', 'Tickets par règlement']])], [...STOCKED, 'contact', 'till_line', 'till_payment', 'till_cash', 'product_combo', 'product_promo'], ['till_sale', 'till_session'], ['t_go', 't_today', 't_basket', 't_yesterday', 't_last', 't_best']);
}
const APP = (id => ({ id, ...SCREEN_APPS[id] }))(Object.hasOwn(SCREEN_APPS, QS.get('app') || '') ? QS.get('app') : 'alm');
if (APP.id === 'recruiting') CALC.job = [['apps', 'Applications', 'Candidatures', 'Int']];
if (APP.id === 'events') CALC.event = [['taken', 'Seats taken', 'Places prises', 'Int']];
if (APP.id === 'courses') CALC.course = [['people', 'People', 'Personnes', 'Int']];
if (APP.id === 'project-work') CALC.project = [['done', 'Progress', 'Avancement', 'Percent']];
const appTables = () => new Set([...APP.side.flatMap(x => x.length === 1 ? [x[0]] : x[3] === 'page' ? [] : x[3].map(k => Array.isArray(k) ? k[0] : k)), ...APP.tables]);
/* where the host keeps what the home page shows: one per app, since several apps share a base */
const HOME = APP.id === 'alm' ? 'home' : 'home:' + APP.id;
function sideOf() {
  const e = [[kt('Accueil', 'Home'), 'house', 'home']], one = (k, sub) => { if (Array.isArray(k)) { const d = BYKEY[k[0]]; if (d && fld(d, k[1])) e.push([kt(k[3], k[2]), 'chart-line', `report:${d.name}:${k[1]}`, 1]); } else if (BYKEY[k]) e.push([BYKEY[k].plural, BYKEY[k].icon, BYKEY[k].name, sub]); };
  APP.pages?.forEach(([page, en, fr, icon]) => e.push([kt(fr, en), icon, page]));
  APP.side.forEach(x => { if (x.length === 1) return one(x[0]); if (x[3] === 'page') return e.push([kt(x[1], x[0]), x[2], x[4]]); if (!x[3].some(k => BYKEY[Array.isArray(k) ? k[0] : k])) return; e.push([kt(x[1], x[0]), x[2], 'section']); x[3].forEach(k => one(k, 1)); });
  if (APP.site) e.push([kt('Publication', 'Publishing'), 'globe', 'site']);
  if (APP.rules) e.push([kt('Règles', 'Rules'), 'list-checks', 'rules']);
  return side(e);
}

/* ---------- reading ---------- */
/* what a record holds in the base: the fields it shows, and the ones only an editor writes (LAY.hide) */
const held = d => [...vf(d).filter(f => !f.calc), ...d.kept];
const toRow = (d, r) => {
  const o = { name: r.id, _c: +new Date(r.created.at), _m: +new Date(r.modified.at), _by: who(r.created.by), _byRaw: r.created.by || '', _mby: who(r.modified.by), _like: PINS.has(r.id) ? 1 : 0, _smp: isSmp(r.created.by) };
  held(d).forEach(f => { o[f.n] = inOf(f, r.values[f.k]); }); return o;
};
/* the sample data (samples.js): who wrote it, and how much of it each app has; null when this person does not decide about it */
const isSmp = b => String(b || '').startsWith('sample:');
let SMP = null;
const smpOf = db => { SMP = db.samples ? { of: db.samples, on: db.modules.filter(m => m.state === 'active').map(m => m.id) } : null; };
const who = b => isSmp(b) ? kt('un exemple', 'a sample') : b === 'person' ? kt('toi', 'You') : b === 'agent' || b === 'kaby' ? 'Kaby' : String(b || '').startsWith('member:') ? kt('un membre', 'a member') : 'Kybernos';
const inOf = (f, v) => f.keys ? (Array.isArray(v) ? v.map(k => f.o.find(l => f.keys[l] === k)).filter(Boolean) : f.o.find(l => f.keys[l] === v) || (f.t === 'Multi' ? [] : '')) : v ?? (['Links', 'Files', 'Multi'].includes(f.t) ? [] : f.t === 'Check' ? false : '');
const outOf = (f, v) => f.keys ? (Array.isArray(v) ? v.map(l => f.keys[l]) : f.keys[v] ?? null) : Array.isArray(v) || typeof v === 'boolean' ? v : v === '' || v === undefined ? null : v;
const PINS = new Set(), SNAP = new Map(), IDS = new Map(), GONE = new Set();
let FP = '', SEQ = 0, LOST = false;
const copyOf = (d, r) => Object.fromEntries(held(d).map(f => [f.n, Array.isArray(r[f.n]) ? [...r[f.n]] : r[f.n]]));
/* made on this screen and not given to the host yet: a table read again meanwhile keeps it */
const unsent = id => String(id).startsWith('new-') && !SNAP.has(id) && !IDS.has(id);
/* `PARTS.unsaved(d)`: for an app that saves a moment after the last key, what is typed and not written yet. Asked once the host has answered, it gives a function that puts this back on the rows just read */
async function loadTable(d) {
  const r = await api('GET', '/records' + qs({ object: d.key })); if (!r.ok) return r; const back = PARTS.unsaved?.(d);
  const only = APP.only?.[d.key], mine = (d.rows || []).filter(x => unsent(x.name)); d.rows = r.records.filter(x => !only || only[1].includes(x.values[only[0]])).map(x => toRow(d, x)); [...SNAP.keys()].forEach(k => { if (SNAP.get(k).d === d) SNAP.delete(k); }); d.rows.forEach(x => SNAP.set(x.name, { d, v: copyOf(d, x) })); d.rows.push(...mine); back?.(); return r;
}
// Match runProgress: a legacy pass without visible evidence needs replay.
function doneLabel(d) { return d.key === 'test_result' || d.key === 'test_case' ? kt('réussis', 'passed') : T('done'); }
function almVerdict(r) {
  const key = fld(BYKEY.test_result, 'verdict')?.keys?.[r.verdict];
  if (key === 'passed' && !/[^\s\p{Cc}\p{Default_Ignorable_Code_Point}]/u.test(r.evidence || '')) return 'not_run';
  return key || 'not_run';
}
function almCounts(r) {
  const res = BYKEY.test_result;
  if (!res || !fld(res, 'verdict') || !fld(res, 'run')) return null;
  const counts = { passed: 0, failed: 0, blocked: 0, not_run: 0 };
  for (const x of res.rows) if (x.run === r.name) counts[almVerdict(x)]++;
  return Object.values(counts);
}
function almRunState(d, r) { return fld(d, 'status')?.keys?.[r.status] ?? r.status; }
var ALM_PREV = ALM_PREV || new Map(), ALM_FLASH = ALM_FLASH || new Map();
/** The agent shown for a run: its own field when known, otherwise who started it. */
function almAgentLabel(r) {
  const own = typeof r.agent === 'string' ? r.agent.trim() : '';
  if (own) return own;
  if (r._by === 'Kaby') return 'Kaby';
  if (r._byRaw === 'recette-continue') return kt('Recette continue', 'Continuous test');
  if (r._byRaw === 'kpm-to-alm') return 'KPM';
  if (r._by === 'Kybernos') return kt('Recette continue', 'Continuous test');
  return r._by || 'Kaby';
}
function almAgentCell(r) {
  return `<span class="alm-agent"><i class="alm-agent-ico" aria-hidden="true">${ic('bot', 14)}</i><span>${h(almAgentLabel(r))}</span></span>`;
}
/** A run's counters in one stable segmented bar: no badge grows, only the segment that changed lights up. */
function almCounterBar(counts, flash) {
  const [passed, failed, blocked, notRun] = counts, f = flash || {};
  const changed = k => !!(f.at && f.prev && f.next && Date.now() - f.at < 1600 && f.prev[k] !== f.next[k]);
  const parts = [];
  if (passed > 0) parts.push(`<span class="alm-counter ok${changed(0) ? ' bump' : ''}"><i aria-hidden="true"></i>${passed} ${kt(passed === 1 ? 'fait' : 'faits', 'done')}</span>`);
  parts.push(`<span class="alm-counter wait${changed(3) ? ' bump' : ''}"><i aria-hidden="true"></i>${notRun} ${kt('en attente', 'waiting')}</span>`);
  if (failed > 0) parts.push(`<span class="alm-counter fail${changed(1) ? ' bump' : ''}"><i aria-hidden="true"></i>${failed} ${kt(failed === 1 ? 'échec' : 'échecs', 'failed')}</span>`);
  if (blocked > 0) parts.push(`<span class="alm-counter hold${changed(2) ? ' bump' : ''}"><i aria-hidden="true"></i>${blocked} ${kt(blocked === 1 ? 'bloqué' : 'bloqués', 'blocked')}</span>`);
  return `<span class="alm-counters" role="group" aria-label="${h(kt('Compteurs du run', 'Run counters'))}">${parts.join('')}</span>`;
}
/** In the Test runs list, a running row carries its segmented counters; its spinner and clock live in the État column. */
function almRunListLead(d, r) {
  if (almRunState(d, r) !== 'running') return null;
  const counts = almCounts(r); if (!counts) return null;
  return `<span class="alm-row-live"><span class="alm-row-title">${h(r[d.title])}</span>${almCounterBar(counts, ALM_FLASH.get(r.name))}</span>`;
}
/** The État cell of a running test run: spinner and ticking clock when /alm-live reports it, "Sans activité" otherwise. */
PARTS.statusCell = (d, r, f) => {
  if (d.key !== 'test_run' || f.n !== d.status || almRunState(d, r) !== 'running') return null;
  const st = fld(d, d.status), ro = !!(st && st.ro);
  const since = Number(r._c), hasSince = Number.isFinite(since) && since > 0;
  const last = Number(r._m || r._c), hasLast = Number.isFinite(last) && last > 0;
  const sinceText = hasSince ? h(kt('depuis ', 'for ')) + `<span class="alm-elapsed" data-since="${since}">${h(almElapsed(Date.now() - since))}</span>` : h(kt('En cours', 'Running'));
  const staleText = hasLast ? h(kt('dernière activité · ', 'last activity · ')) + h(ago(last)) : h(kt('Sans activité', 'No activity'));
  const chev = ro ? '' : ic('chevron-down', 12);
  const sel = ro ? '' : `<select data-st="${h(r.name)}" aria-label="${h(f.l)} ${T('of')} ${h(r.name)}">${f.o.map(o => `<option${o === r[f.n] ? ' selected' : ''}>${h(o)}</option>`).join('')}</select>`;
  return `<span class="alm-state-cell"><span class="bs ${d.colors[r[f.n]] || 'gray'} alm-state-pill"><span class="alm-state-live"><i class="alm-spin" aria-hidden="true"></i>${h(r[f.n])}</span><span class="alm-state-stale">${h(kt('Sans activité', 'No activity'))}</span>${chev}${sel}</span><span class="alm-state-meta"><span class="alm-state-live">${sinceText}</span><span class="alm-state-stale">${staleText}</span></span></span>`;
};
/** Compact elapsed time for a running test run: seconds under a minute, then minutes, hours and days. */
function almElapsed(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  if (total < 60) return total + ' s';
  const m = Math.floor(total / 60), s = total % 60;
  if (m < 60) return s ? `${m} min ${s} s` : `${m} min`;
  const hr = Math.floor(m / 60), mm = m % 60;
  if (hr < 24) return mm ? `${hr} h ${String(mm).padStart(2, '0')}` : `${hr} h`;
  const d = Math.floor(hr / 24), hh = hr % 24, day = kt('j', 'd');
  return hh ? `${d} ${day} ${hh} h` : `${d} ${day}`;
}
function refreshRun(previous) {
  const box = $('#main .alm-run'), draft = S.draft;
  if (!box || !previous || previous.name !== S.name || draft?.name !== S.name || D() !== BYKEY.test_run) return;
  const row = live(), counts = row && almCounts(row);
  if (!counts) { stopActivity?.(); return; }
  box.querySelectorAll('.alm-counts b').forEach((el, i) => {
    if (el.textContent !== String(counts[i])) el.textContent = String(counts[i]);
  });
  // Keep local edits, but never save a stale running state over a completed run.
  for (const key of ['status', 'ended_on']) {
    if (draft[key] !== previous[key] || draft[key] === row[key]) continue;
    draft[key] = row[key];
    const input = $('#f_' + key);
    if (input) input.value = row[key] || '';
  }
  if (!S.dirty && $('#hst')) $('#hst').innerHTML = stBtn(D(), row);
  const runState = almRunState(D(), row);
  if (runState !== 'running') stopActivity?.();
  if (runState !== 'running') box.querySelector?.('.alm-running')?.remove?.();
}
PARTS.top.test_run = (d, r) => {
  const counts = almCounts(r); if (!counts) return '';
  const labels = [kt('Réussis', 'Passed'), kt('Échecs', 'Failed'), kt('Bloqués', 'Blocked'), kt('À jouer', 'Pending')];
  const runState = almRunState(d, r);
  const since = Number(r._c), hasSince = Number.isFinite(since) && since > 0;
  const running = runState === 'running'
    ? `<span class="alm-running"><i class="alm-spin" aria-hidden="true"></i><span>${hasSince ? h(kt('En cours depuis ', 'Running for ')) + `<span class="alm-elapsed" data-since="${since}">${h(almElapsed(Date.now() - since))}</span>` : h(kt('En cours', 'Running'))}</span></span>`
    : '';
  const meta = `<div class="alm-meta" role="group" aria-label="${h(kt('Agent et exécution', 'Agent and execution'))}">
    <span class="alm-meta-item"><i class="alm-agent-ico" aria-hidden="true">${ic('bot', 15)}</i><span><small>${h(kt('Agent', 'Agent'))}</small><b>${h(almAgentLabel(r))}</b></span></span>
    <span class="alm-meta-item"><span><small>${h(kt('Modèle', 'Model'))}</small><b>${h(r.model || '—')}</b></span></span>
    <span class="alm-meta-item"><span><small>${h(kt('Coût', 'Cost'))}</small><b>${h(r.cost || '—')}</b></span></span>
  </div>`;
  return `<section class="fs alm-run"><div class="alm-run-head"><strong>${h(r[d.title])}</strong>${running}</div>${meta}<div class="alm-counts" role="status">${counts.map((n, i) => `<span><b>${n}</b>${labels[i]}</span>`).join('')}</div></section>`;
};
/* numbers that come from other tables: the progress of a run, the last verdict of a case */
function calc() {
  const res = BYKEY.test_result, by = (d, n) => { const m = new Map(); d?.rows.forEach(r => [].concat(r[n] || []).forEach(k => m.get(k)?.push(r) || m.set(k, [r]))); return m; }, key = almVerdict;
  if (BYKEY.test_run && res) {
    const m = by(res, 'run');
    BYKEY.test_run.rows.forEach(r => {
      const l = m.get(r.name) || [], counts = { passed: 0, failed: 0, blocked: 0, not_run: 0 };
      for (const x of l) counts[key(x)]++;
      r['%progress'] = l.length ? Math.round((counts.passed + counts.failed + counts.blocked) / l.length * 100) : 0;
      r['%failed'] = counts.failed;
      const sig = [counts.passed, counts.failed, counts.blocked, counts.not_run].join('|');
      const prev = ALM_PREV.get(r.name);
      if (prev !== undefined && prev !== sig) {
        const p = prev.split('|').map(Number);
        ALM_FLASH.set(r.name, { at: Date.now(), dir: counts.failed > p[1] || counts.blocked > p[2] ? 'down' : 'up', prev: p, next: [counts.passed, counts.failed, counts.blocked, counts.not_run] });
      }
      ALM_PREV.set(r.name, sig);
    });
  }
  if (BYKEY.test_case) { const d = BYKEY.test_case, f = fld(d, '%verdict'), m = by(res, 'case'), lab = k => f.o.find(l => f.keys[l] === k); d.rows.forEach(r => { const x = (m.get(r.name) || []).filter(q => ['passed', 'failed', 'blocked'].includes(key(q))).sort((a, b) => String(b.played_at || '').localeCompare(String(a.played_at || '')) || b._m - a._m)[0]; r['%verdict'] = lab(x ? key(x) : 'not_run'); }); }
  if (BYKEY.test_scenario && BYKEY.test_case) { const m = by(BYKEY.test_case, 'scenario'); BYKEY.test_scenario.rows.forEach(r => { r['%cases'] = (m.get(r.name) || []).length; }); }
  PARTS.calc.forEach(fn => fn());
  if (BYKEY.alm_version && BYKEY.bug) { const b = BYKEY.bug, m = by(b, 'seen_in'); BYKEY.alm_version.rows.forEach(r => { r['%bugs'] = (m.get(r.name) || []).filter(x => !b.done.includes(x.status)).length; }); }
}

/* ---------- writing: what differs from the last known state goes to the host, in order ---------- */
let LINE = Promise.resolve(), WAIT = 0;
/* `PARTS.refs(text)`: what an app does with a text that names a record inside it */
const real = v => Array.isArray(v) ? v.map(real) : IDS.get(v) ?? (PARTS.refs && typeof v === 'string' ? PARTS.refs(v) : v);
const same = (a, b) => Array.isArray(a) || Array.isArray(b) ? JSON.stringify(a || []) === JSON.stringify(b || []) : (a ?? '') === (b ?? '');
/* the host may change other records after a write (a total, a stock): they are read again as soon as nothing waits */
const queue = fn => { WAIT++; LINE = LINE.then(fn).catch(() => {}).finally(() => { WAIT--; if (!WAIT) setTimeout(watch, 40); }); };
/* the refusals of a module in the language of the page, by code: the host words them for the agents */
const REFUSALS = {};
const why = r => REFUSALS[r.error] || (r.error === 'waiting' ? kt('envoyé dans « À valider », rien ne change avant un accord', 'sent to “To Approve”, nothing changes before somebody approves') : r.error === 'forbidden' ? kt('tes droits ne le permettent pas', 'your rights do not allow it') : r.errors?.[0]?.message || r.message || kt('le serveur local ne répond pas', 'the local server does not answer'));
/* `at`: what was typed when a rule prevented it. It goes back on screen, not saved, so that nobody types it twice */
/* `again` makes the change one that is still to be sent. `PARTS.unsent(again)`: for an app that sends it once more by itself when the host gave no answer */
async function refused(d, r, at, again) {
  if (r.error === 'network' && again && PARTS.unsent) return PARTS.unsent(again);
  await loadTable(d); calc();
  if (r.error === 'rule' && r.rule && PARTS.ruled) { if (at && S.dt === d.name && S.name === at.name) Object.assign(S, at.made ? { name: '*', peek: false, draft: { name: '*', ...at.now }, dirty: true } : live() ? { draft: { ...structuredClone(live()), ...at.now }, dirty: true } : { name: null, dirty: false }); else if (S.name && S.name !== '*' && !live()) S.name = null; draw(); return PARTS.ruled(r); }
  if (S.name && S.dt === d.name && !live()) Object.assign(S, { name: null, dirty: false }); draw(); toast(kt('Pas enregistré : ', 'Not saved: ') + why(r));
}
function sync() {
  let hit = false; const seen = new Set();
  if (IDS.size) Object.values(DT).forEach(d => { if (d.rows.some(r => IDS.has(r.name))) d.rows = d.rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, IDS.has(v) || Array.isArray(v) ? real(v) : v]))); });
  Object.values(DT).forEach(d => d.rows.forEach(r => {
    seen.add(r.name); const s = SNAP.get(r.name), now = copyOf(d, r);
    if (!s) {
      hit = true; SNAP.set(r.name, { d, v: now }); const back = GONE.delete(r.name);
      if (back) return queue(async () => { const x = await api('POST', '/write', { db: DB, object: d.key, op: 'restore', id: real(r.name) }); if (!x.ok) await refused(d, x, undefined, () => { SNAP.delete(r.name); GONE.add(r.name); }); });
      return queue(async () => {
        const values = {}; held(d).forEach(f => { if (!f.ro) { const v = outOf(f, real(now[f.n])); if (v !== null && !(Array.isArray(v) && !v.length)) values[f.k] = v; } });
        const x = await api('POST', '/write', { db: DB, object: d.key, op: 'create', values }); if (!x.ok) return refused(d, x, { name: r.name, now, made: true }, () => SNAP.delete(r.name));
        renamed(d, r.name, x.record.id); filled(d, x.record); draw();
      });
    }
    const ch = held(d).filter(f => !f.ro && !same(now[f.n], s.v[f.n])); if (!ch.length) return;
    hit = true; const was = Object.fromEntries(ch.map(f => [f.n, s.v[f.n]])); s.v = now; const values = Object.fromEntries(ch.map(f => [f.k, f])), id = r.name;
    queue(async () => { const x = await api('POST', '/write', { db: DB, object: d.key, op: 'update', id: real(id), values: Object.fromEntries(Object.entries(values).map(([k, f]) => [k, outOf(f, real(now[f.n]))])) }); if (!x.ok) return refused(d, x, { name: S.name === id ? id : real(id), now }, () => Object.assign(SNAP.get(real(id))?.v || {}, was)); if (x.record && vf(d).some(f => f.ro && !f.calc)) { filled(d, x.record, true); calc(); draw(); } });
  }));
  SNAP.forEach((s, id) => { if (seen.has(id)) return; hit = true; SNAP.delete(id); GONE.add(id); queue(async () => { const x = await api('POST', '/write', { db: DB, object: s.d.key, op: 'delete', id: real(id) }); if (!x.ok) await refused(s.d, x, undefined, () => { GONE.delete(id); SNAP.set(id, s); }); }); });
  if (hit) calc();
}
/* the host gives a new row its id: every place that knew it under its first name follows */
function renamed(d, a, b) {
  IDS.set(a, b); const s = SNAP.get(a); if (s) { SNAP.delete(a); SNAP.set(b, s); } if (GONE.delete(a)) GONE.add(b);
  const fix = r => Object.keys(r).forEach(k => { if (r[k] === a) r[k] = b; else if (Array.isArray(r[k]) && r[k].includes(a)) r[k] = r[k].map(x => x === a ? b : x); });
  Object.values(DT).forEach(x => x.rows.forEach(fix)); SNAP.forEach(x => fix(x.v)); if (S.name === a) S.name = b; if (S.draft) fix(S.draft); if (S.sel.delete(a)) S.sel.add(b);
}

/* what the host wrote by itself in a field left blank (the number of a ticket), or in one that only it writes (`ro`, the state of an expense): shown at once, in the open record too, or the next save would blank it */
function filled(d, rec, only) {
  const row = d.rows.find(r => r.name === rec.id), s = SNAP.get(rec.id), none = v => v === '' || v === null || v === undefined; if (!row || !s || !rec.values) return;
  vf(d).forEach(f => { const v = rec.values[f.k]; if (f.ro && !f.calc && !f.secret && !Array.isArray(v) && f.k in rec.values) { const x = none(v) ? '' : inOf(f, v); s.v[f.n] = x; [row, S.draft?.name === rec.id && S.draft].forEach(o => { if (o) o[f.n] = x; }); return; }
    if (only || f.calc || f.secret || none(v) || Array.isArray(v) || !none(s.v[f.n])) return; s.v[f.n] = inOf(f, v); [row, S.draft?.name === rec.id && S.draft].forEach(o => { if (o && none(o[f.n])) o[f.n] = inOf(f, v); }); });
}

/* ---------- what somebody else changed: Kaby, another window, a person of the team ---------- */
async function lastSeq() { const r = await api('GET', '/journal' + qs({ limit: 1 })); return r.ok ? r.entries[0]?.seq || 0 : 0; }
async function watch() {
  if (document.visibilityState === 'hidden' || WAIT) return;
  const st = await api('GET', '/state?lang=' + LANG), db = st.ok && st.dbs.find(x => x.id === DB); if (!st.ok || !db) { if (!LOST) { LOST = true; toast(kt('Le serveur local ne répond plus.', 'The local server is not answering.')); } return; }
  LOST = false; if (db.fingerprint === FP || WAIT) return; const j = await api('GET', '/journal' + qs({ limit: 100 })); if (!j.ok || WAIT) return;
  const news = j.entries.filter(e => e.seq > SEQ), far = news.length === j.entries.length && news.length > 0 || JSON.stringify(db.samples) !== JSON.stringify(SMP?.of), touched = new Set(news.flatMap(e => [e.object, ...PARTS.moved[e.object] || []])); SEQ = Math.max(SEQ, ...j.entries.map(e => e.seq));
  const previous = APP.id === 'alm' && S.name && BYKEY.test_run && D() === BYKEY.test_run && live();
  const list = Object.values(DT).filter(d => far || touched.has(d.key)); for (const d of list) await loadTable(d); if (WAIT) return;
  takeViews(db); FP = db.fingerprint; await readLayout(); calc();
  if (!$('#dlg').open && !typing()) draw(); else if (previous) refreshRun(previous);
}
/* everything again, after a change the journal does not tell row by row */
async function reread() { FP = ''; SMP = null; await watch(); }
const typing = () => { const a = document.activeElement; return S.dirty || popAt || (a && a.matches('input:not([type=checkbox]),textarea,select,[contenteditable=true]') && a.value); };
/* the columns of a list are those of the table's first view, so Kaby and the other screens see the same choice */
function takeViews(db) {
  smpOf(db);
  db.objects.forEach(o => { const d = BYKEY[o.key]; if (!d) return; VIEWS0[o.key] = o.views; const v = o.views.find(x => x.kind === 'table'); d.view = v || null;
    if (v?.state.hidden.length) { const hid = new Set(v.state.hidden), shown = vf(d).filter(f => f.calc ? d.dcols.includes(f.n) : !hid.has(f.k) && !['Text', 'Files'].includes(f.t) && f.n !== d.title).map(f => f.n); d.cols = [...d.dcols.filter(n => shown.includes(n)), ...shown.filter(n => !d.dcols.includes(n))].slice(0, 7); } else d.cols = [...d.dcols];
    vf(d).forEach(f => { f.list = f.n === d.title || d.cols.includes(f.n); }); });
}
async function saveCols(d) {
  const keep = new Set(d.cols), hidden = vf(d).filter(f => !f.calc && f.n !== d.title && !keep.has(f.n)).map(f => f.k), v = d.view;
  const r = await api('POST', '/view', { db: DB, object: d.key, op: 'save', view: v ? { ...v, state: { ...v.state, hidden } } : { name: d.plural, kind: 'table', state: { flt: { conj: 'and', items: [] }, sorts: [], hidden } } });
  if (r.ok) d.view = r.view; else toast(kt('Colonnes pas enregistrées : ', 'Columns not saved: ') + why(r));
}

/* ---------- what each person arranges for themselves stays in this browser ---------- */
const LS = 'kb-screens:' + DB + (APP.id === 'alm' ? '' : ':' + APP.id);
const memo = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } };
let MEMO = '';
function remember() {
  const s = JSON.stringify({ pins: Object.values(DT).flatMap(d => d.rows.filter(r => r._like).map(r => r.name)), saved: SAVED, seen: BSEEN, mini: MINI, fold: S.fold, per: S.per, open: S.open, at: { page: S.page, dt: DT[S.dt]?.key, view: S.view } });
  if (s !== MEMO) { MEMO = s; try { localStorage.setItem(LS, s); } catch { /* private window: nothing is kept */ } }
}
