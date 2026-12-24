// The Projects page (project-view.html). It reads with one request, GET /kybernos-db/projects, and shows what the answer of modules/project-read.mjs holds, nothing more.
//
// It is read-only unless that answer also holds `assignments`: the detail then lets the person choose who is in charge of the project and who does each task.
// With `edits`, it also offers the forms that create or change a project and its tasks, limited to the fields named there. The customer of a project also needs `customers`, the ones the person may choose.
// Such a change is previewed by the server, then confirmed by hand (POST /kybernos-db/project-assignment or /kybernos-db/project-edit). There is one at a time. No request is ever sent twice, and the page reads everything again after a change or a refusal.
// With `hints`, a form also shows what the declared rules say about its fields. They are advice only: they send nothing, change nothing and never prevent a preview.
// With `viewSuggestions` and `savedViews`, the person may also ask Kaby for a new view of the projects, previewed then confirmed the same way (POST /kybernos-db/project-views), and open the saved ones.
// An open view shows the columns and the order given by the server: the search, the filters and the sort of the page never apply to it.
// When it comes with `management`, the person may also rename it, duplicate it, or pin it in the shared bar of Tables, previewed then confirmed the same way. It is never deleted here, and never becomes the default.
// With `preferences`, the person may mark projects as favorites and choose what the page shows first, for themselves only (POST /kybernos-db/project-preferences). Such a choice is saved at once, without a preview: it changes no project and no view.
// The calendar places the tasks of the projects listed on their due date, a civil day that no time zone moves. It is offered only when that field was received, and never uses the dates of a project.
// With `activity`, an open project and the sheet of a task offer their history, read only when the person unfolds it (POST /kybernos-db/project-activity). It names the fields that changed, never their values nor who changed them, and is forgotten as soon as anything else happens on the page.
// With `discussion`, they also offer a private discussion, read only when the person opens it (POST /kybernos-db/project-discussion). It always names who can read it. A message leaves by its button only, and trying again after an unclear answer sends the same one, which the server knows by its nonce.
// A message being written is never lost to a link, a form or a refresh of the page: it has to be posted or discarded first.
// From an open project, a task and a customer whose name the person may see open as read-only sheets, made only of what was already received. The way back lives in memory, never in the address, and is forgotten at each reading.
// The list, the cards, a saved view, an open project and the sheet of a task also offer a factual summary, worked out here from the last reading when the person unfolds it (project-summary.mjs). It sends and keeps nothing, uses no AI, and folds as soon as the page is drawn again.
//
// A field absent from a record is a field the person may not see or that has no value: its label is not shown either. No total and no cost is computed outside that summary, and no currency is assumed.
// The data lives in memory only, and is dropped before each reload, on any refusal and when the page is left. Every value reaches the page as a text node.

import { summarizeProjects } from '/project-core/project-summary.mjs'
import { evaluateRules } from '/project-core/rules.mjs'

const ENDPOINT = '/kybernos-db/projects'
const ASSIGN_ENDPOINT = '/kybernos-db/project-assignment'
const EDIT_ENDPOINT = '/kybernos-db/project-edit'
const VIEW_ENDPOINT = '/kybernos-db/project-views'
const PREFERENCES_ENDPOINT = '/kybernos-db/project-preferences'
const ACTIVITY_ENDPOINT = '/kybernos-db/project-activity'
const DISCUSSION_ENDPOINT = '/kybernos-db/project-discussion'
const TIMEOUT_MS = 20000
/** Kaby has to think before a view can be previewed. The person can stop it at any time. */
const SUGGEST_TIMEOUT_MS = 35000
/** The longest delay setTimeout takes: a longer one would fire at once. */
const MAX_DELAY_MS = 2 ** 31 - 1

const PROJECT_KEYS = ['title', 'status', 'health', 'progress', 'budget', 'currency', 'start_date', 'end_date', 'customer', 'responsible']
const TASK_KEYS = ['title', 'project', 'status', 'due_date', 'assignee']
/** The columns of the list. The customer and the person in charge may be bare ids: they wait for the detail. */
const COLUMNS = ['title', 'status', 'health', 'progress', 'budget', 'end_date']
/** What a card shows under the name. */
const CARD = ['status', 'health', 'progress', 'budget']
const MODES = ['list', 'cards', 'calendar']
/** The months the calendar can show, January 0001 to December 9999, counted as `monthOf` does. */
const FIRST_MONTH = 12
const LAST_MONTH = 9999 * 12 + 11
const FILTERS = ['status', 'health']
/** Never the budget: two amounts may be in different currencies. */
const SORTS = ['title', 'progress']
const FACTS = ['status', 'health', 'progress', 'budget', 'start_date', 'end_date']
const INFO = ['customer', 'responsible']
const SEARCHED = ['title', 'status', 'health', 'customer', 'responsible']
/** The fields that can be assigned: the first on a project, the second on a task. */
const ASSIGNABLE = ['responsible', 'assignee']
/** The fields a form can hold, in its order. The project of a task is set when the task is created, never typed nor changed. */
const EDITABLE = {
  project: ['title', 'customer', 'status', 'health', 'progress', 'budget', 'currency', 'start_date', 'end_date'],
  project_task: ['title', 'status', 'due_date', 'project'],
}
/** The most customers an answer may offer. */
const MAX_CUSTOMERS = 100
/** Without the right to write these, nothing can be created. */
const REQUIRED = { project: ['title'], project_task: ['title', 'project'] }
/** The choices of modules/projects.json and modules/project-tasks.json. */
const OPTIONS = {
  project: { status: ['planned', 'in_progress', 'done', 'cancelled'], health: ['on_track', 'at_risk', 'blocked'] },
  project_task: { status: ['todo', 'in_progress', 'done'] },
}
const NUMERIC = ['progress', 'budget']
/** What a suggested or saved view may show, filter and sort (modules/project-views.mjs). */
const VIEW_KEYS = ['title', 'health', 'status', 'progress', 'budget', 'currency']
const VIEW_KINDS = ['table', 'cards']
const MAX_REQUEST = 700
const MAX_VIEW_NAME = 60
/** The refusals that another name may solve: they bring the form back, with what was typed. */
const NAME_ERRORS = ['name-taken', 'unchanged', 'invalid-view']
const EVENT_KINDS = ['create', 'update', 'delete', 'restore']
/** The most events a history may hold. */
const MAX_EVENTS = 20
/** The most a discussion may hold, and the longest name and message in it. */
const MAX_PARTICIPANTS = 30
const MAX_MESSAGES = 30
const MAX_PARTICIPANT_NAME = 80
const MAX_MESSAGE = 1000

const TEXT = {
  en: {
    title: 'Projects', refresh: 'Refresh', back: 'Projects', backLabel: 'Back to projects', search: 'Search…', searchLabel: 'Search projects', loading: 'Loading projects…',
    fields: {
      title: 'Name', status: 'Status', health: 'Health', progress: 'Progress', budget: 'Budget', currency: 'Currency', start_date: 'Start', end_date: 'End', customer: 'Customer (ID)', responsible: 'Person in charge (ID)',
      id: 'Project ID', due_date: 'Due', assignee: 'Assigned to (ID)',
    },
    untitled: 'Untitled', noTitle: 'Name not provided', unreadable: 'Unreadable value', noCurrency: 'currency not provided',
    count: (n) => `${n} ${n === 1 ? 'project' : 'projects'}`,
    none: ['No projects', 'There is no project you can see here.'],
    noMatch: ['No match', 'No project received matches this search.'],
    noMatchFiltered: ['No match', 'No project received matches these filters. Reset them to see the whole list.'],
    view: {
      label: 'View', list: 'List', cards: 'Cards', calendar: 'Calendar', all: 'All',
      sort: 'Sort', received: 'Default order', sorts: { title: 'Name (A to Z)', progress: 'Progress (highest first)' },
      reset: 'Reset', resetLabel: 'Reset search, filters and sorting',
    },
    calendar: {
      label: 'Task due dates', go: { previous: 'Previous', today: 'Today', next: 'Next' }, goLabel: { previous: 'Previous month', today: 'Today', next: 'Next month' },
      count: (n) => `${n} ${n === 1 ? 'task' : 'tasks'} due`,
      none: 'No task is due this month.',
      nonePartial: 'No task received is due this month, but the answer is incomplete: some may be missing.',
      others: (n) => `${n} due in other months.`,
      undated: 'No due date',
      unplaced: (n) => n === 1 ? '1 task is not placed here: its due date was not provided or could not be read.' : `${n} tasks are not placed here: their due date was not provided or could not be read.`,
    },
    tasks: 'Linked tasks',
    noTasks: 'This project has no linked task.',
    noTasksPartial: 'No task was received for this project, but the answer is incomplete: some may be missing.',
    tasksHidden: 'Tasks are not available: they are not enabled here, or your access does not include them. This does not mean the project has none.',
    mirror: ['Mirror', 'These projects come from the published copy of the application.'],
    truncated: ['Incomplete list', 'The answer reached its size limit: projects or tasks may be missing. Search, filters and sorting only cover what was received.'],
    assign: {
      fields: { responsible: 'Person in charge', assignee: 'Assigned to' },
      nobody: 'Nobody', change: 'Change', give: 'Assign', openLabel: (action, field, title) => `${action}: ${field}, ${title}`,
      choose: 'Choose a person', none: 'Nobody (remove the assignment)', unlisted: (id) => `${id} (not in the list)`,
      preview: 'Preview', confirm: 'Confirm', cancel: 'Cancel', before: 'Before', after: 'After',
      check: 'Nothing is saved yet. Check the change, then confirm.',
      previewing: 'Preparing the preview…', confirming: 'Saving…', cancelling: 'Cancelling…', cancelled: 'Change cancelled.',
      expired: 'The preview has expired and nothing was saved. Ask for a new one.',
      saved: ['Assignment saved', 'The project was read again.'],
      refused: ['Change refused', 'Nothing was saved. The project was read again.'],
      unknown: ['Result unknown', 'No clear answer came back: the change may have been saved. The project was read again, check it before you start over.'],
      noPreview: ['Preview unavailable', 'Nothing was saved. The project was read again.'],
      notCancelled: ['Cancellation not acknowledged', 'You did not confirm the change, so it was not saved. The project was read again.'],
    },
    // completes and replaces the wording of `assign`
    edit: {
      open: { project: { create: 'New project', update: 'Edit project' }, project_task: { create: 'New task', update: 'Edit' } },
      titles: { project: { create: 'New project', update: 'Edit project' }, project_task: { create: 'New task', update: 'Edit task' } },
      openLabel: (action, title) => `${action}: ${title}`,
      fields: { progress: 'Progress (%)', project: 'Project', customer: 'Customer' },
      required: (label) => `${label} (required)`, parent: (title) => `Project: ${title}`, empty: 'Empty', noCustomer: 'No customer', amend: 'Back to the form',
      hints: 'Hints', unchanged: 'No field has changed.',
      invalid: { title: 'Enter a name.', number: 'Enter a number, such as 1250.50, or leave the field empty.', date: 'Enter a full date, or leave the field empty.',
        progress: 'Enter a percentage from 0 to 100.', currency: 'Use three uppercase letters, for example EUR.' },
      saved: ['Saved', 'The page was read again.'],
      refused: ['Change refused', 'Nothing was saved. The page was read again.'],
      unknown: ['Result unknown', 'No clear answer came back: the change may have been saved. The page was read again, check it before you start over.'],
      noPreview: ['Preview unavailable', 'Nothing was saved. The page was read again.'],
      notCancelled: ['Cancellation not acknowledged', 'You did not confirm the change, so it was not saved. The page was read again.'],
    },
    // completes and replaces the wording of `assign`
    suggest: {
      open: 'Ask Kaby for a view', title: 'New view with Kaby', pick: 'Saved view', all: 'All projects', back: 'Back to all projects',
      request: 'Describe the view you want', example: 'Example: blocked projects as cards, highest progress first, with their budget.',
      sent: 'Only this request and the structure of the table (its fields and their choices) are sent to Kaby. The content of your projects is not.',
      shared: 'This view will be shared with the people who use this base. It does not become the default view, and no project is changed.',
      preview: 'Prepare the view', stop: 'Stop', confirm: 'Create the view', amend: 'Change the request',
      previewing: 'Kaby is preparing the view…', stopped: 'Preparation stopped. Nothing was saved.', confirming: 'Creating the view…', cancelled: 'View cancelled.',
      check: 'Nothing is saved yet. Check the view, then create it if it suits you.',
      parts: { request: 'Your request', name: 'Name', kind: 'Format', columns: 'Columns', filter: 'Criteria', sorts: 'Sort', count: 'Result' },
      kinds: { table: 'List', cards: 'Cards' }, dirs: { asc: 'ascending', desc: 'descending' }, colon: ': ',
      noFilter: 'None: every project', every: 'All of these must be met:', projects: 'Projects, in the order of the view',
      nothing: ['No match', 'No project meets the criteria of this view for now.'],
      saved: ['View created', 'It is now among the saved views.'],
      notOpened: 'View not opened', savedNotOpened: 'View created, but not opened',
      refused: 'View not created', nothingSaved: 'Nothing was saved.',
      unknown: ['Result unknown', 'No clear answer came back: the view may have been created. The page was read again, look for it among the saved views before you start over.'],
      noPreview: ['Preview unavailable', 'No usable answer came back. Nothing was saved.'],
      notCancelled: ['Cancellation not acknowledged', 'You did not confirm the view, so it was not created. The page was read again.'],
      reasons: {
        forbidden: 'Your session does not allow it.',
        unavailable: 'The service did not answer correctly. Try again later.',
        busy: 'Too many previews are under way. Try again later.',
        expired: 'The preview has expired.',
        changed: 'The projects or the views changed in the meantime.',
        gone: 'This view no longer exists, or it can no longer be shown here.',
        mismatch: 'The answer could not be read, or does not match the projects received.',
        'mixed-currencies': 'The budgets involved are not all in one known currency, so they cannot be compared. Limit the view to a single currency.',
        'name-taken': 'Another view already has this name. Ask for a different one.',
        'invalid-view': 'The view does not fit what can be shown here. Describe it differently.',
        'too-many-records': 'This base has too many projects for this feature.',
        'unsupported-schema': 'The projects table is no longer the original one, which this feature needs.',
        other: 'The request was not accepted.',
      },
    },
    // completes and replaces the wording of `assign`
    manage: {
      label: 'Manage this shared view',
      open: { rename: 'Rename', duplicate: 'Duplicate', pin: 'Pin in Tables', unpin: 'Unpin from Tables' },
      titles: { rename: 'Rename the shared view', duplicate: 'Duplicate the shared view', pin: 'Pin the view in Tables', unpin: 'Unpin the view from Tables' },
      name: `Name (${MAX_VIEW_NAME} characters at most)`, copyOf: (name) => `${name} (copy)`, sides: { before: 'Original', after: 'Copy' },
      pinned: 'Pinned in Tables', notPinned: 'Not pinned in Tables', amend: 'Change the name',
      invalid: { empty: 'Enter a name.', long: `Use ${MAX_VIEW_NAME} characters at most.`, same: 'The view already has this name.' },
      scope: {
        rename: 'This view is shared: the people who use this base will see its new name.',
        duplicate: 'The copy will be shared with the people who use this base. It will not be pinned, and the original view stays as it is.',
        pin: 'This view will appear in the shared bar of Tables, for the people who use this base.',
        unpin: 'This view will leave the shared bar of Tables, for the people who use this base. It is not deleted, and can still be opened.',
      },
      kept: 'No project is changed, nor your view at startup, nor the default view.',
      saved: ['Saved', 'The shared views were read again.'],
      refused: 'Shared view not changed',
      unknown: ['Result unknown', 'No clear answer came back: the change may have been saved. The page was read again, check the shared views before you start over.'],
      noPreview: ['Preview unavailable', 'Nothing was saved. The page was read again.'],
      notCancelled: ['Cancellation not acknowledged', 'You did not confirm the change, so it was not saved. The page was read again.'],
      reasons: {
        'default-protected': 'This would change the default view of Tables, which is protected.',
        unchanged: 'The view is already like this: there is nothing to change.',
        'name-taken': 'Another view already has this name. Choose a different one.',
        'invalid-view': 'The view or its name cannot be accepted here.',
      },
    },
    prefs: {
      star: 'Favorite', only: 'My favorites', start: 'My view at startup', saving: 'Saving your choice…',
      mine: 'Only you see this choice. The shared default stays the same.',
      views: 'Saved views', missingView: 'Saved view (not available)', missing: (label) => `${label} (not available)`,
      added: 'Added to your favorites.', removed: 'Removed from your favorites.', started: 'Startup view saved.',
      noFavorites: ['No favorites', 'None of the projects received is among your favorites. Open a project and use its star to add it.'],
      notSaved: 'Choice not saved',
      reasons: {
        forbidden: 'Your session does not allow it.',
        changed: 'Your preferences changed in the meantime. The page was read again: make your choice again if it is still needed.',
        invalid: 'The project or the view is no longer available, or the choice was not accepted. The page was read again.',
      },
      unknown: ['Result unknown', 'No clear answer came back: your choice may have been saved. The page was read again, check it before you start over.'],
    },
    nav: {
      kinds: { task: 'Task', project: 'Project', customer: 'Customer' },
      back: { project: (name) => `Back to project: ${name}`, customer: (name) => `Back to customer: ${name}` },
      projects: 'Linked projects',
      partial: 'The answer is incomplete: other projects of this customer may be missing.',
      held: 'Finish or cancel the change under way before opening another page.',
    },
    activity: {
      title: 'History', loading: 'Loading the history…', count: (n) => `${n} ${n === 1 ? 'change' : 'changes'} shown.`,
      kinds: { create: 'Created', update: 'Updated', delete: 'Deleted', restore: 'Restored' }, fields: 'Fields',
      none: 'The history has no change to show.',
      more: 'Only the latest changes are shown: there are older ones.',
      failed: 'The history could not be read. Refresh the page, then try again.',
      forbidden: ['History not available', 'Your session does not allow it. The page was read again.'],
      held: 'Finish or cancel the change under way before opening the history.',
    },
    chat: {
      title: 'Private discussion', loading: 'Loading the discussion…', reload: 'Read again', count: (n) => `${n} ${n === 1 ? 'message' : 'messages'} shown.`,
      audience: (n) => `${n} ${n === 1 ? 'participant' : 'participants'}`,
      warning: 'Everyone listed here can read this discussion. Share only what all of them are allowed to see. Nobody is notified, and no message is sent to an AI.',
      changed: 'The discussion has changed. Check the participants before you post.',
      locked: 'This draft belongs to the previous discussion. Discard it before writing to this group.',
      none: 'No message yet.', more: 'Only the latest messages are shown: there are older ones.',
      input: `Your message (${MAX_MESSAGE} characters at most)`, post: 'Post', cancel: 'Discard message', posting: 'Posting…', posted: 'Message posted.', discarded: 'Message discarded.',
      readOnly: 'You cannot post in this discussion.',
      tooLong: `The message is too long: use ${MAX_MESSAGE} characters at most.`,
      failed: 'The discussion could not be read. Try again.',
      refused: 'The message was not posted. Read the discussion again before you retry.',
      unknown: 'No clear answer came back: the message may have been posted. Read the discussion again to check. Posting the same text again from here will not duplicate it.',
      forbidden: ['Discussion not available', 'Your session does not allow it. The page was read again.'],
      busy: 'Finish or cancel the change under way before opening the discussion.',
      held: 'Your message is not posted yet. Post it or discard it before you leave, edit or refresh this page.',
    },
    summary: {
      title: 'Factual summary',
      local: 'Calculated on this page from its last reading. Nothing is sent or saved, and no AI is used.',
      scopes: {
        list: 'Scope: the projects shown with the current search and filters.',
        view: 'Scope: the projects of this saved view, limited to its columns.',
        project: 'Scope: this project.',
        task: 'Scope: this task.',
      },
      withTasks: 'The linked tasks received are counted.', withoutTasks: 'Tasks are not counted.',
      partial: 'Partial data: the answer reached its size limit, so projects or tasks may be missing from this summary.',
      none: 'No summary can be made from what was received.',
      facts: { progress: 'Declared progress', budget: 'Total budget', end_date: 'Project end date', done: 'Tasks done', nextDue: 'First due date of the open tasks', undated: 'Open tasks without a due date' },
    },
    errors: {
      forbidden: ['Access denied', 'Your session does not give access to projects. Check that you are signed in.'],
      unavailable: ['Projects unavailable', 'The project base is not available right now.'],
      failed: ['Could not load projects', 'The answer did not arrive or could not be read. Try refreshing.'],
    },
  },
  fr: {
    title: 'Projets', refresh: 'Actualiser', back: 'Projets', backLabel: 'Retour aux projets', search: 'Rechercher…', searchLabel: 'Rechercher un projet', loading: 'Chargement des projets…',
    fields: {
      title: 'Nom', status: 'Statut', health: 'Santé', progress: 'Avancement', budget: 'Budget', currency: 'Devise', start_date: 'Début', end_date: 'Fin', customer: 'Client (identifiant)', responsible: 'Responsable (identifiant)',
      id: 'Identifiant du projet', due_date: 'Échéance', assignee: 'Attribuée à (identifiant)',
    },
    untitled: 'Sans titre', noTitle: 'Nom non communiqué', unreadable: 'Valeur illisible', noCurrency: 'devise non communiquée',
    count: (n) => `${n} ${n < 2 ? 'projet' : 'projets'}`,
    none: ['Aucun projet', 'Aucun projet n’est visible ici pour toi.'],
    noMatch: ['Aucun résultat', 'Aucun projet reçu ne correspond à cette recherche.'],
    noMatchFiltered: ['Aucun résultat', 'Aucun projet reçu ne correspond à ces filtres. Réinitialise-les pour revoir toute la liste.'],
    view: {
      label: 'Affichage', list: 'Liste', cards: 'Cartes', calendar: 'Calendrier', all: 'Tout',
      sort: 'Tri', received: 'Ordre par défaut', sorts: { title: 'Nom (A à Z)', progress: 'Avancement (décroissant)' },
      reset: 'Réinitialiser', resetLabel: 'Réinitialiser la recherche, les filtres et le tri',
    },
    calendar: {
      label: 'Échéances des tâches', go: { previous: 'Précédent', today: 'Aujourd’hui', next: 'Suivant' }, goLabel: { previous: 'Mois précédent', today: 'Aujourd’hui', next: 'Mois suivant' },
      count: (n) => `${n} ${n < 2 ? 'tâche' : 'tâches'} à échéance`,
      none: 'Aucune tâche n’arrive à échéance ce mois-ci.',
      nonePartial: 'Aucune tâche reçue n’arrive à échéance ce mois-ci, mais la réponse est incomplète : il peut en manquer.',
      others: (n) => `${n} à échéance d’autres mois.`,
      undated: 'Sans échéance',
      unplaced: (n) => n === 1 ? '1 tâche n’est pas placée ici : son échéance n’a pas été communiquée ou est illisible.' : `${n} tâches ne sont pas placées ici : leur échéance n’a pas été communiquée ou est illisible.`,
    },
    tasks: 'Tâches liées',
    noTasks: 'Aucune tâche n’est liée à ce projet.',
    noTasksPartial: 'Aucune tâche reçue pour ce projet, mais la réponse est incomplète : il peut en manquer.',
    tasksHidden: 'Tâches non disponibles : elles ne sont pas activées ici, ou ton accès ne les comprend pas. Cela ne veut pas dire que le projet n’en a aucune.',
    mirror: ['Miroir', 'Ces projets viennent de la copie publiée de l’application.'],
    truncated: ['Liste incomplète', 'La réponse a atteint sa limite de taille : des projets ou des tâches peuvent manquer. La recherche, les filtres et le tri ne portent que sur ce qui a été reçu.'],
    assign: {
      fields: { responsible: 'Responsable', assignee: 'Attribuée à' },
      nobody: 'Personne', change: 'Modifier', give: 'Attribuer', openLabel: (action, field, title) => `${action} : ${field}, ${title}`,
      choose: 'Choisir une personne', none: 'Personne (retirer l’affectation)', unlisted: (id) => `${id} (hors de la liste)`,
      preview: 'Aperçu', confirm: 'Confirmer', cancel: 'Annuler', before: 'Avant', after: 'Après',
      check: 'Rien n’est encore enregistré. Vérifie le changement, puis confirme.',
      previewing: 'Préparation de l’aperçu…', confirming: 'Enregistrement…', cancelling: 'Annulation…', cancelled: 'Changement annulé.',
      expired: 'L’aperçu a expiré et rien n’a été enregistré. Demandes-en un nouveau.',
      saved: ['Affectation enregistrée', 'La fiche a été relue.'],
      refused: ['Changement refusé', 'Rien n’a été enregistré. La fiche a été relue.'],
      unknown: ['Résultat inconnu', 'Aucune réponse claire n’est revenue : le changement a peut-être été enregistré. La fiche a été relue, vérifie-la avant de recommencer.'],
      noPreview: ['Aperçu indisponible', 'Rien n’a été enregistré. La fiche a été relue.'],
      notCancelled: ['Annulation sans accusé de réception', 'Tu n’as pas confirmé le changement, il n’a donc pas été enregistré. La fiche a été relue.'],
    },
    edit: {
      open: { project: { create: 'Nouveau projet', update: 'Modifier le projet' }, project_task: { create: 'Nouvelle tâche', update: 'Modifier' } },
      titles: { project: { create: 'Nouveau projet', update: 'Modifier le projet' }, project_task: { create: 'Nouvelle tâche', update: 'Modifier la tâche' } },
      openLabel: (action, title) => `${action} : ${title}`,
      fields: { progress: 'Avancement (%)', project: 'Projet', customer: 'Client' },
      required: (label) => `${label} (obligatoire)`, parent: (title) => `Projet : ${title}`, empty: 'Vide', noCustomer: 'Aucun client', amend: 'Revenir au formulaire',
      hints: 'Aides', unchanged: 'Aucun champ n’a changé.',
      invalid: { title: 'Saisis un nom.', number: 'Saisis un nombre, par exemple 1250,50, ou laisse le champ vide.', date: 'Saisis une date complète, ou laisse le champ vide.',
        progress: 'Saisis un pourcentage entre 0 et 100.', currency: 'Utilise trois lettres majuscules, par exemple EUR.' },
      saved: ['Enregistré', 'La page a été relue.'],
      refused: ['Changement refusé', 'Rien n’a été enregistré. La page a été relue.'],
      unknown: ['Résultat inconnu', 'Aucune réponse claire n’est revenue : le changement a peut-être été enregistré. La page a été relue, vérifie-la avant de recommencer.'],
      noPreview: ['Aperçu indisponible', 'Rien n’a été enregistré. La page a été relue.'],
      notCancelled: ['Annulation sans accusé de réception', 'Tu n’as pas confirmé le changement, il n’a donc pas été enregistré. La page a été relue.'],
    },
    suggest: {
      open: 'Demander une vue à Kaby', title: 'Nouvelle vue avec Kaby', pick: 'Vue enregistrée', all: 'Tous les projets', back: 'Retour à tous les projets',
      request: 'Décris la vue que tu veux', example: 'Exemple : les projets bloqués en cartes, les plus avancés d’abord, avec leur budget.',
      sent: 'Seules cette consigne et la structure de la table (ses champs et leurs choix) sont transmises à Kaby. Le contenu de tes projets ne l’est pas.',
      shared: 'Cette vue sera partagée avec les personnes qui utilisent cette base. Elle ne devient pas la vue par défaut, et aucun projet n’est modifié.',
      preview: 'Préparer la vue', stop: 'Arrêter', confirm: 'Créer la vue', amend: 'Modifier la consigne',
      previewing: 'Kaby prépare la vue…', stopped: 'Préparation arrêtée. Rien n’a été enregistré.', confirming: 'Création de la vue…', cancelled: 'Vue annulée.',
      check: 'Rien n’est encore enregistré. Vérifie la vue, puis crée-la si elle te convient.',
      parts: { request: 'Ta consigne', name: 'Nom', kind: 'Format', columns: 'Colonnes', filter: 'Critères', sorts: 'Tri', count: 'Résultat' },
      kinds: { table: 'Liste', cards: 'Cartes' }, dirs: { asc: 'croissant', desc: 'décroissant' }, colon: ' : ',
      noFilter: 'Aucun : tous les projets', every: 'Tous doivent être remplis :', projects: 'Projets, dans l’ordre de la vue',
      nothing: ['Aucun résultat', 'Aucun projet ne remplit les critères de cette vue pour le moment.'],
      saved: ['Vue créée', 'Elle est maintenant parmi les vues enregistrées.'],
      notOpened: 'Vue non ouverte', savedNotOpened: 'Vue créée, mais pas ouverte',
      refused: 'Vue non créée', nothingSaved: 'Rien n’a été enregistré.',
      unknown: ['Résultat inconnu', 'Aucune réponse claire n’est revenue : la vue a peut-être été créée. La page a été relue, cherche-la parmi les vues enregistrées avant de recommencer.'],
      noPreview: ['Aperçu indisponible', 'Aucune réponse utilisable n’est revenue. Rien n’a été enregistré.'],
      notCancelled: ['Annulation sans accusé de réception', 'Tu n’as pas confirmé la vue, elle n’a donc pas été créée. La page a été relue.'],
      reasons: {
        forbidden: 'Ta session ne le permet pas.',
        unavailable: 'Le service n’a pas répondu correctement. Réessaie plus tard.',
        busy: 'Trop d’aperçus sont en cours. Réessaie plus tard.',
        expired: 'L’aperçu a expiré.',
        changed: 'Les projets ou les vues ont changé entre-temps.',
        gone: 'Cette vue n’existe plus, ou ne peut plus être affichée ici.',
        mismatch: 'La réponse n’a pas pu être lue, ou ne correspond pas aux projets reçus.',
        'mixed-currencies': 'Les budgets concernés ne sont pas tous dans une même devise connue : ils ne peuvent pas être comparés. Limite la vue à une seule devise.',
        'name-taken': 'Une autre vue porte déjà ce nom. Demandes-en un différent.',
        'invalid-view': 'La vue ne correspond pas à ce qui peut être affiché ici. Décris-la autrement.',
        'too-many-records': 'Cette base contient trop de projets pour cette fonction.',
        'unsupported-schema': 'La table des projets n’est plus celle d’origine, dont cette fonction a besoin.',
        other: 'La demande n’a pas été acceptée.',
      },
    },
    manage: {
      label: 'Gérer cette vue partagée',
      open: { rename: 'Renommer', duplicate: 'Dupliquer', pin: 'Épingler dans Tables', unpin: 'Désépingler de Tables' },
      titles: { rename: 'Renommer la vue partagée', duplicate: 'Dupliquer la vue partagée', pin: 'Épingler la vue dans Tables', unpin: 'Désépingler la vue de Tables' },
      name: `Nom (${MAX_VIEW_NAME} caractères au plus)`, copyOf: (name) => `${name} (copie)`, sides: { before: 'Original', after: 'Copie' },
      pinned: 'Épinglée dans Tables', notPinned: 'Non épinglée dans Tables', amend: 'Modifier le nom',
      invalid: { empty: 'Saisis un nom.', long: `Utilise ${MAX_VIEW_NAME} caractères au plus.`, same: 'La vue porte déjà ce nom.' },
      scope: {
        rename: 'Cette vue est partagée : les personnes qui utilisent cette base verront son nouveau nom.',
        duplicate: 'La copie sera partagée avec les personnes qui utilisent cette base. Elle ne sera pas épinglée, et la vue d’origine reste telle quelle.',
        pin: 'Cette vue apparaîtra dans la barre partagée de Tables, pour les personnes qui utilisent cette base.',
        unpin: 'Cette vue quittera la barre partagée de Tables, pour les personnes qui utilisent cette base. Elle n’est pas supprimée et peut toujours être ouverte.',
      },
      kept: 'Aucun projet n’est modifié, ni ton affichage au démarrage, ni la vue par défaut.',
      saved: ['Enregistré', 'Les vues partagées ont été relues.'],
      refused: 'Vue partagée non modifiée',
      unknown: ['Résultat inconnu', 'Aucune réponse claire n’est revenue : le changement a peut-être été enregistré. La page a été relue, vérifie les vues partagées avant de recommencer.'],
      noPreview: ['Aperçu indisponible', 'Rien n’a été enregistré. La page a été relue.'],
      notCancelled: ['Annulation sans accusé de réception', 'Tu n’as pas confirmé le changement, il n’a donc pas été enregistré. La page a été relue.'],
      reasons: {
        'default-protected': 'Cela changerait la vue par défaut de Tables, qui est protégée.',
        unchanged: 'La vue est déjà ainsi : il n’y a rien à changer.',
        'name-taken': 'Une autre vue porte déjà ce nom. Choisis-en un différent.',
        'invalid-view': 'La vue ou son nom ne peut pas être accepté ici.',
      },
    },
    prefs: {
      star: 'Favori', only: 'Mes favoris', start: 'Mon affichage au démarrage', saving: 'Enregistrement de ton choix…',
      mine: 'Ce choix ne change pas la vue par défaut des autres.',
      views: 'Vues enregistrées', missingView: 'Vue enregistrée (indisponible)', missing: (label) => `${label} (indisponible)`,
      added: 'Ajouté à tes favoris.', removed: 'Retiré de tes favoris.', started: 'Affichage au démarrage enregistré.',
      noFavorites: ['Aucun favori', 'Aucun des projets reçus n’est dans tes favoris. Ouvre un projet et utilise son étoile pour l’ajouter.'],
      notSaved: 'Choix non enregistré',
      reasons: {
        forbidden: 'Ta session ne le permet pas.',
        changed: 'Tes préférences ont changé entre-temps. La page a été relue : refais ton choix s’il est toujours utile.',
        invalid: 'Le projet ou la vue n’est plus disponible, ou le choix n’a pas été accepté. La page a été relue.',
      },
      unknown: ['Résultat inconnu', 'Aucune réponse claire n’est revenue : ton choix a peut-être été enregistré. La page a été relue, vérifie-le avant de recommencer.'],
    },
    nav: {
      kinds: { task: 'Tâche', project: 'Projet', customer: 'Client' },
      back: { project: (name) => `Retour au projet : ${name}`, customer: (name) => `Retour au client : ${name}` },
      projects: 'Projets liés',
      partial: 'La réponse est incomplète : d’autres projets de ce client peuvent manquer.',
      held: 'Termine ou annule le changement en cours avant d’ouvrir une autre fiche.',
    },
    activity: {
      title: 'Historique', loading: 'Chargement de l’historique…', count: (n) => `${n} ${n < 2 ? 'changement affiché' : 'changements affichés'}.`,
      kinds: { create: 'Création', update: 'Modification', delete: 'Suppression', restore: 'Restauration' }, fields: 'Champs',
      none: 'L’historique n’a aucun changement à montrer.',
      more: 'Seuls les derniers changements sont affichés : il y en a de plus anciens.',
      failed: 'L’historique n’a pas pu être lu. Actualise la page, puis réessaie.',
      forbidden: ['Historique non disponible', 'Ta session ne le permet pas. La page a été relue.'],
      held: 'Termine ou annule le changement en cours avant d’ouvrir l’historique.',
    },
    chat: {
      title: 'Discussion privée', loading: 'Chargement de la discussion…', reload: 'Relire', count: (n) => `${n} ${n < 2 ? 'message affiché' : 'messages affichés'}.`,
      audience: (n) => `${n} ${n < 2 ? 'participant' : 'participants'}`,
      warning: 'Toutes les personnes listées ici peuvent lire cette discussion. Ne partage que ce qu’elles ont toutes le droit de voir. Personne n’est notifié, et aucun message n’est transmis à une IA.',
      changed: 'La discussion a changé. Vérifie les participants avant de publier.',
      locked: 'Ce brouillon appartient à la discussion précédente. Abandonne-le avant d’écrire à ce groupe.',
      none: 'Aucun message pour le moment.', more: 'Seuls les derniers messages sont affichés : il y en a de plus anciens.',
      input: `Ton message (${MAX_MESSAGE} caractères au plus)`, post: 'Publier', cancel: 'Abandonner le message', posting: 'Publication…', posted: 'Message publié.', discarded: 'Message abandonné.',
      readOnly: 'Tu ne peux pas publier dans cette discussion.',
      tooLong: `Le message est trop long : utilise ${MAX_MESSAGE} caractères au plus.`,
      failed: 'La discussion n’a pas pu être lue. Réessaie.',
      refused: 'Le message n’a pas été publié. Relis la discussion avant de réessayer.',
      unknown: 'Aucune réponse claire n’est revenue : le message a peut-être été publié. Relis la discussion pour vérifier. Publier de nouveau le même texte d’ici ne créera pas de doublon.',
      forbidden: ['Discussion non disponible', 'Ta session ne le permet pas. La page a été relue.'],
      busy: 'Termine ou annule le changement en cours avant d’ouvrir la discussion.',
      held: 'Ton message n’est pas encore publié. Publie-le ou abandonne-le avant de quitter, modifier ou actualiser cette page.',
    },
    summary: {
      title: 'Synthèse factuelle',
      local: 'Calculée sur cette page à partir de sa dernière lecture. Rien n’est envoyé ni enregistré, et aucune IA n’est utilisée.',
      scopes: {
        list: 'Périmètre : les projets affichés avec la recherche et les filtres actuels.',
        view: 'Périmètre : les projets de cette vue enregistrée, limités à ses colonnes.',
        project: 'Périmètre : ce projet.',
        task: 'Périmètre : cette tâche.',
      },
      withTasks: 'Les tâches liées reçues sont comptées.', withoutTasks: 'Les tâches ne sont pas comptées.',
      partial: 'Données partielles : la réponse a atteint sa limite de taille, des projets ou des tâches peuvent manquer dans cette synthèse.',
      none: 'Aucune synthèse ne peut être faite à partir de ce qui a été reçu.',
      facts: { progress: 'Avancement déclaré', budget: 'Budget total', end_date: 'Date de fin du projet', done: 'Tâches terminées', nextDue: 'Première échéance des tâches ouvertes', undated: 'Tâches ouvertes sans échéance' },
    },
    errors: {
      forbidden: ['Accès refusé', 'Ta session ne donne pas accès aux projets. Vérifie que tu es connecté.'],
      unavailable: ['Projets indisponibles', 'La base des projets n’est pas disponible pour le moment.'],
      failed: ['Chargement impossible', 'La réponse n’est pas arrivée ou n’a pas pu être lue. Essaie d’actualiser.'],
    },
  },
}

/** Usual choice keys: tone, English, French. Any other value is shown exactly as received, in a neutral tone. */
const CHOICES = {
  draft: ['mut', 'Draft', 'Brouillon'],
  planned: ['mut', 'Planned', 'Prévu'],
  todo: ['mut', 'To do', 'À faire'],
  to_do: ['mut', 'To do', 'À faire'],
  active: ['blue', 'Active', 'Actif'],
  in_progress: ['blue', 'In progress', 'En cours'],
  on_hold: ['gold', 'On hold', 'En pause'],
  paused: ['gold', 'Paused', 'En pause'],
  blocked: ['red', 'Blocked', 'Bloqué'],
  done: ['green', 'Done', 'Terminé'],
  completed: ['green', 'Completed', 'Terminé'],
  cancelled: ['mut', 'Cancelled', 'Annulé'],
  canceled: ['mut', 'Cancelled', 'Annulé'],
  on_track: ['green', 'On track', 'En bonne voie'],
  at_risk: ['gold', 'At risk', 'À risque'],
  off_track: ['red', 'Off track', 'En difficulté'],
}

const locale = (navigator.languages ?? [navigator.language]).find((l) => /^(fr|en)\b/i.test(l)) ?? 'en'
const lang = /^fr/i.test(locale) ? 'fr' : 'en'
const t = TEXT[lang]
const numbers = new Intl.NumberFormat(locale, { maximumSignificantDigits: 17 })
const percents = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
const dates = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** A moment, unlike a due date: shown in the time zone of the person. */
const moments = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })
const calendarFormat = (options) => new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory', timeZone: 'UTC' })
const monthNames = calendarFormat({ month: 'long' })
const dayNames = calendarFormat({ weekday: 'long', day: 'numeric', month: 'long' })
const weekdays = { short: calendarFormat({ weekday: 'short' }), long: calendarFormat({ weekday: 'long' }) }
const names = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })

const $ = (id) => document.getElementById(id)
const ui = Object.fromEntries(['back', 'back-label', 'title', 'count', 'refresh', 'refresh-label', 'main', 'notices', 'tools', 'search', 'content', 'live'].map((id) => [id, $(id)]))

// ── State ──

/** 'idle' (page left), 'loading', 'ready', or the name of a refusal in `t.errors`. */
let phase = 'idle'
/** `{ projects, tasks, truncated, published, assignments, edits, customers, hints, views, preferences, activity, discussion }` while `phase` is 'ready', else null. `activity` says whether a history can be asked for, `discussion` whether a discussion can. `assignments` is null when nobody can be assigned, `customers` when no customer can be chosen, `views` when no view can be asked for nor opened, `preferences` when the person has none to set, each of `hints` when its form has no rule, and the lists of `edits` are empty when nothing can be edited. */
let data = null
/** The saved view that is open, `{ id, view, ids, management }`, or null for all the projects. It only goes with the `data` it was opened on. `management` is null when the person cannot manage it. */
let shown = null
/** The id of the open project, or null for the list. */
let selected = null
let query = ''
/** One of MODES. A refusal brings the list back, and so does an answer without due dates when it is the calendar. */
let mode = 'list'
/** The month of the calendar, as `monthOf` counts it, or null until there is a due date to choose it from. It stays while a project is open. */
let month = null
/** The id of the task the open project was reached from, in the calendar, or null. */
let origin = null
/** The sheet open over the project, `{ kind, id }` where `kind` is 'task' or 'customer', or null for the project itself. */
let sheet = null
/** The places left on the way here, `{ selected, origin, sheet }`, the oldest first. None is there twice, so it holds three at most: a project, its customer, another of their projects. */
let trail = []
/** The value chosen for each of FILTERS and the `sort`, one of SORTS, empty when nothing is chosen, and whether only the `favorites` are listed. */
let filters = noFilters()
/** Whether the startup view was applied, or there was none: it is only for the first projects received after the page is opened. */
let started = false
/** The preference being saved, as it was asked for, or null. There is one at a time, and never together with a `change`. */
let saving = null
/** The history unfolded, `{ object, record, controller }`, or null. It has its own controller, and never goes together with a `change` nor with `saving`. */
let unfolded = null
/**
 * The discussion open, or null: `{ object, record, toggle, panel, nodes, thread, changed, busy, draft, nonces, controller }`. Like the history, it never goes together with a `change` nor with `saving`.
 * `thread` is what was received last, or null; `changed` says whether its participants are no longer those shown before; `busy` is what the request under way is called, or null; `nonces` holds the one of each text whose posting is not known to have succeeded.
 */
let talk = null
/** The number of the latest request: an answer that carries another one is too late, and ignored. */
let ticket = 0
let controller = null
/**
 * The change under way, or null: `{ kind, step, id, preview, expired, timer }`, with `{ field, current, choice }` when `kind` is ASSIGN, `{ object, op, record, project, keys, draft, inputs, loaded }` when it is EDIT (`loaded`: the ids of the rules that applied when the form opened), `{ text, said }` when it is VIEW (`said`: why there is no preview, or null) and `{ op, revision, pinned, current, name, said, input }` when it is MANAGE (`current`: the name of the view, `name`: the one typed).
 * `step` is 'pick', 'previewing', 'preview', 'confirming' or 'cancelling'; `preview` holds the server's token only during the last three, and for a view as soon as it is received.
 */
let change = null
/** What the last change came to, `[tone, [title, text]]`, or null. It never names anyone. */
let flash = null

// ── The answer ──

const isPlain = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const isRows = (v) => Array.isArray(v) && v.every((r) => isPlain(r) && typeof r.id === 'string' && isPlain(r.values))
const pick = (record, keys) => ({ id: record.id, values: Object.fromEntries(keys.filter((k) => Object.hasOwn(record.values, k)).map((k) => [k, record.values[k]])) })

/** What can be assigned and to whom, or null, which leaves the page read-only: absent, or not in the expected shape. */
function acceptAssignments (value) {
  if (!isPlain(value) || !Array.isArray(value.fields) || !Array.isArray(value.people)) return null
  if (!value.people.every((p) => isPlain(p) && typeof p.id === 'string' && !isBlank(p.id) && typeof p.name === 'string')) return null
  const people = value.people.map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, locale))
  return { fields: ASSIGNABLE.filter((f) => value.fields.includes(f)), people }
}

/** The fields each action may write, `{ project: { create, update }, project_task: { create, update } }`. Whatever is absent or not in the expected shape gives an empty list, which offers nothing. */
function acceptEdits (value) {
  const keysOf = (object, op) => {
    const keys = isPlain(value) && isPlain(value[object]) ? value[object][op] : null
    return Array.isArray(keys) ? EDITABLE[object].filter((k) => keys.includes(k)) : []
  }
  return Object.fromEntries(Object.keys(EDITABLE).map((object) => [object, { create: keysOf(object, 'create'), update: keysOf(object, 'update') }]))
}

/** The customers the person may choose, or null, which offers no choice and names nobody: absent, or not in the expected shape. */
function acceptCustomers (value) {
  if (!Array.isArray(value) || value.length > MAX_CUSTOMERS) return null
  if (!value.every((c) => isPlain(c) && typeof c.id === 'string' && !isBlank(c.id) && typeof c.name === 'string')) return null
  return value.map(({ id, name }) => ({ id, name })).sort((a, b) => names.compare(a.name, b.name))
}

/** The table and the rules of each form, `{ project: { object, rules }, project_task: { object, rules } }`, null for a form without any. The engine checks the rest each time it runs. */
function acceptHints (value) {
  const hintsFor = (key) => {
    const entry = isPlain(value) ? value[key] : null
    return isPlain(entry) && isPlain(entry.object) && entry.object.key === key && Array.isArray(entry.rules) ? { object: entry.object, rules: entry.rules } : null
  }
  return Object.fromEntries(Object.keys(EDITABLE).map((key) => [key, hintsFor(key)]))
}

/** The saved views that can be opened, `[{ id, name }]`, or null, which offers neither to open one nor to ask for one. */
function acceptViews (suggestions, value) {
  if (suggestions !== true || !Array.isArray(value)) return null
  if (!value.every((v) => isPlain(v) && typeof v.id === 'string' && !isBlank(v.id) && typeof v.name === 'string')) return null
  return value.map(({ id, name }) => ({ id, name }))
}

/** What the page shows first: null for the list, `{ mode }` or `{ view }`. */
function isStart (value) {
  if (value === null) return true
  if (!isPlain(value) || Object.keys(value).length !== 1) return false
  return MODES.includes(value.mode) || (typeof value.view === 'string' && !isBlank(value.view))
}

/** The person's own preferences, `{ revision, favorites, start }`, or null, which offers none: absent, or not in the expected shape. A startup view that cannot be opened is kept, so that the person can see it and choose another one. */
function acceptPreferences (value) {
  if (!isPlain(value) || !Number.isSafeInteger(value.revision) || value.revision < 0 || !isStart(value.start)) return null
  if (!Array.isArray(value.favorites) || !value.favorites.every((id) => typeof id === 'string' && !isBlank(id))) return null
  return { revision: value.revision, favorites: new Set(value.favorites), start: value.start, unavailableStart: value.unavailableStart === true }
}

/** The answer cut down to what the page knows, or null when it does not have the expected shape: a wrong answer is never shown in part. */
function accept ({ projects, tasks, truncated, published, assignments, edits, customers, hints, viewSuggestions, savedViews, preferences, activity, discussion }) {
  if (!isRows(projects) || !(tasks === null || isRows(tasks)) || typeof truncated !== 'boolean' || typeof published !== 'boolean') return null
  return { projects: projects.map((p) => pick(p, PROJECT_KEYS)), tasks: tasks && tasks.map((r) => pick(r, TASK_KEYS)), truncated, published, assignments: acceptAssignments(assignments), edits: acceptEdits(edits), customers: acceptCustomers(customers), hints: acceptHints(hints), views: acceptViews(viewSuggestions, savedViews), preferences: acceptPreferences(preferences), activity: activity === true, discussion: discussion === true }
}

/** A view and its projects, `{ view, ids }`, or null when anything in it could not be shown exactly as the server means it. */
function acceptView ({ view, ids }, projects) {
  if (!isPlain(view) || typeof view.name !== 'string' || isBlank(view.name) || !VIEW_KINDS.includes(view.kind)) return null
  const { name, kind, columns, filter, sorts } = view
  if (!Array.isArray(columns) || !columns.includes('title') || !columns.every((k) => VIEW_KEYS.includes(k)) || new Set(columns).size !== columns.length) return null
  const isCondition = (c) => isPlain(c) && VIEW_KEYS.includes(c.k) && (NUMERIC.includes(c.k) ? c.op === 'eq' && isNumber(c.v) : c.op === 'is' && typeof c.v === 'string')
  if (!isPlain(filter) || filter.conj !== 'and' || !Array.isArray(filter.items) || !filter.items.every(isCondition)) return null
  if (!Array.isArray(sorts) || !sorts.every((s) => isPlain(s) && VIEW_KEYS.includes(s.k) && ['asc', 'desc'].includes(s.dir))) return null
  const known = new Set(projects.map((p) => p.id))
  if (!Array.isArray(ids) || !ids.every((id) => known.has(id)) || new Set(ids).size !== ids.length) return null
  return { view: { name, kind, columns, filter, sorts }, ids }
}

/** What managing an open view needs, `{ revision, pinned }`, or null, which offers nothing: absent, or not in the expected shape. */
function acceptManagement (value) {
  if (!isPlain(value) || !Number.isSafeInteger(value.revision) || value.revision < 1 || typeof value.pinned !== 'boolean') return null
  return { revision: value.revision, pinned: value.pinned }
}

async function outcomeOf (response) {
  let body = null
  try { body = await response.json() } catch { /* no JSON: the status decides */ }
  if (response.ok && body?.ok === true) {
    const accepted = accept(body)
    return accepted ? { data: accepted } : { error: 'failed' }
  }
  if (body?.error === 'forbidden' || response.status === 401 || response.status === 403) return { error: 'forbidden' }
  if (body?.error === 'unavailable' || response.status === 404 || response.status === 503) return { error: 'unavailable' }
  return { error: 'failed' }
}

/** Ends the request under way, if any, and forgets everything received. */
function drop () {
  ticket += 1
  letGo()
  controller?.abort()
  controller = null
  saving = null
  data = null
  shown = null
  // the open project may still be there after the next reading: the way that led to it is not kept
  sheet = null
  trail = []
}

function noFilters () {
  return { status: '', health: '', sort: '', favorites: false }
}

/** Forgets the search, the filters and the sort. */
function clearFilters () {
  query = ''
  ui.search.value = ''
  filters = noFilters()
}

/** Also forgets what the person opened, typed and filtered. */
function forget () {
  drop()
  selected = null
  leaveCalendar()
  mode = 'list'
  clearFilters()
}

/** Forgets the month and the task opened: both come from the due dates received. */
function leaveCalendar () {
  if (mode === 'calendar') mode = 'list'
  month = null
  origin = null
}

/** What a refused POST gives as its reason: '' when it gives none. */
const errorOf = (response, body) => response.status === 401 || response.status === 403 ? 'forbidden' : typeof body?.error === 'string' ? body.error : ''

/** One reading of the projects: `{ data }` or `{ error }`. */
async function readProjects (current) {
  const timer = setTimeout(() => current.abort(), TIMEOUT_MS)
  try {
    return await outcomeOf(await fetch(ENDPOINT, { method: 'GET', cache: 'no-store', credentials: 'same-origin', redirect: 'error', headers: { accept: 'application/json' }, signal: current.signal }))
  } catch {
    return { error: 'failed' }
  } finally {
    clearTimeout(timer)
  }
}

/** One saved view, on the projects just received: `{ id, view, ids, management }` or `{ error }`. */
async function readView (id, received, current) {
  if (!received.views?.some((v) => v.id === id)) return { error: 'gone' }
  const timer = setTimeout(() => current.abort(), TIMEOUT_MS)
  try {
    const response = await send(VIEW_ENDPOINT, { action: 'open', id }, { signal: current.signal })
    let body = null
    try { body = await response.json() } catch { /* no JSON: the status decides */ }
    if (!response.ok || body?.ok !== true) return { error: errorOf(response, body) || 'unavailable' }
    const accepted = acceptView(body, received.projects)
    return accepted ? { id, ...accepted, management: acceptManagement(body.management) } : { error: 'mismatch' }
  } catch {
    return { error: 'unavailable' }
  } finally {
    clearTimeout(timer)
  }
}

/** A field that is no longer received has no control left: it must not go on filtering unseen, nor keep the calendar open. */
function trimFilters () {
  if (!hasDueDates()) leaveCalendar()
  for (const key of FILTERS) if (choicesOf(key).length === 0) filters[key] = ''
  if (!sortsOf().includes(filters.sort)) filters.sort = ''
  if (data.preferences === null) filters.favorites = false
}

/** Says that a view could not be opened, without losing what the page had to say about a preference or a shared view. */
function notOpened (said, error) {
  if (said === null) return ['gold', [t.suggest.notOpened, reasonOf(error)]]
  if (said[1] === t.suggest.saved) return ['gold', [t.suggest.savedNotOpened, reasonOf(error)]]
  const [tone, [title, text]] = said
  return [tone === 'green' ? 'gold' : tone, [title, `${text} ${t.suggest.notOpened}${t.suggest.colon}${reasonOf(error)}`]]
}

/** Reads everything again, then opens a saved view if its id is given. `said` is what the page then says about the change that led here. The first time, the person's startup view is the one that opens. */
async function load (said = null, viewId = null) {
  drop()
  if (viewId !== null) clearFilters()
  flash = said
  const mine = ticket
  const current = new AbortController()
  controller = current
  phase = 'loading'
  render()
  let outcome = await readProjects(current)
  if (mine !== ticket) return
  let start = null
  if (!outcome.error && !started) {
    started = true
    start = outcome.data.preferences?.start ?? null
    viewId ??= start?.view ?? null
  }
  let opened = null
  if (!outcome.error && viewId !== null) {
    opened = await readView(viewId, outcome.data, current)
    if (mine !== ticket) return
    // the access was withdrawn since the projects were read
    if (opened.error === 'forbidden') outcome = opened
  }
  if (outcome.error) {
    forget()
    phase = outcome.error
  } else {
    controller = null
    data = outcome.data
    phase = 'ready'
    if (!data.projects.some((p) => p.id === selected)) selected = origin = null
    // before trimFilters, which brings the list back when the calendar cannot be offered
    mode = start?.mode ?? mode
    trimFilters()
    if (opened?.error) flash = notOpened(said, opened.error)
    else shown = opened
  }
  render()
  if (flash) ui.live.textContent = [flash[1].join('. '), ui.live.textContent].filter(Boolean).join(' ')
}

// ── Changes: what assignments, forms, new views and shared views share ──

/** The four kinds of change: where they are sent, their wording, what they ask, how they check the answers and what they show. `reason` says a refusal in words. */
const ASSIGN = { endpoint: ASSIGN_ENDPOINT, words: t.assign, request: assignRequest, accept: acceptPerson, done: () => true, form: pickStep, diff: personDiff, opener: assignOpener }
const EDIT = { endpoint: EDIT_ENDPOINT, words: { ...t.assign, ...t.edit }, request: editRequest, accept: acceptEdit, done: editDone, form: editForm, diff: editDiff, opener: editOpenerOf }
/** It has its own way to the preview, askView. */
const VIEW = { endpoint: VIEW_ENDPOINT, timeout: SUGGEST_TIMEOUT_MS, words: { ...t.assign, ...t.suggest }, done: (asked, body) => typeof body.id === 'string' && !isBlank(body.id), reason: (error) => reasonOf(error), form: viewForm, diff: viewDiff, opener: () => ui.tools.querySelector('.prjsv-ask') }
/** The view stays open behind it: giving up shows it again as it was. */
const MANAGE = { endpoint: VIEW_ENDPOINT, words: { ...t.assign, ...t.manage }, request: manageRequest, accept: acceptManage, refuse: refuseManage, done: manageDone, reason: manageReason, form: manageForm, diff: manageDiff, opener: ({ op }) => ui.content.querySelector(`.prjmg-open[data-prjmg-op="${op}"]`) }

const isBusy = () => change !== null && change.step !== 'pick' && change.step !== 'preview'
/** While a confirmed change or a preference is being saved, leaving the detail or refreshing would hide its result. */
const isSaving = () => change?.step === 'confirming' || saving !== null
/** Whether a message is typed in the discussion and not posted yet, or being posted. */
const isWriting = () => talk !== null && !isBlank(talk.draft)
/** Nothing else can be opened over a request under way, nor over a form or a message, which would lose what was typed. */
const isHeld = () => isBusy() || saving !== null || isWriting() || [EDIT, VIEW, MANAGE].includes(change?.kind)
/** The view to open again when the page is read again because of a change: the one being managed. */
const viewBehind = ({ kind, id }) => kind === MANAGE ? id : null

const send = async (endpoint, body, options) => fetch(endpoint, { method: 'POST', mode: 'same-origin', cache: 'no-store', credentials: 'same-origin', redirect: 'error', headers: { accept: 'application/json', 'content-type': 'application/json' }, body: JSON.stringify(body), ...options })

/** Forgets the change under way. A preview nobody will confirm is given back to the server, without waiting for its answer. */
function letGo () {
  if (change === null) return
  const { kind, step, preview, timer } = change
  change = null
  clearTimeout(timer)
  controller?.abort()
  controller = null
  if (preview !== null && (step === 'preview' || step === 'previewing')) send(kind.endpoint, { action: 'cancel', token: preview.token }, { keepalive: true }).catch(() => {})
}

/** One request of the change under way: `{ body }` when accepted, `{ refused, error }` otherwise, or null when the answer comes too late to matter. */
async function ask (request) {
  const mine = ticket
  const asked = change
  const current = new AbortController()
  controller = current
  const timer = setTimeout(() => current.abort(), request.action === 'preview' ? asked.kind.timeout ?? TIMEOUT_MS : TIMEOUT_MS)
  let answer = { refused: false, error: '' }
  try {
    const response = await send(asked.kind.endpoint, request, { signal: current.signal })
    let body = null
    try { body = await response.json() } catch { /* no JSON: the status decides */ }
    if (response.ok && body?.ok === true) answer = { body }
    // after a failure of the server itself, nobody knows what was saved
    else answer = { refused: response.status < 500 && (body?.ok === false || !response.ok), error: errorOf(response, body) }
  } catch { /* no answer: not a refusal either */ } finally {
    clearTimeout(timer)
  }
  if (mine !== ticket || asked !== change) return null
  controller = null
  return answer
}

/** Shows the current step and puts the focus back where it was: in the panel, or on the button that opened it. */
function showStep (said, at = change) {
  render()
  ui.live.textContent = said
  const panel = ui.main.querySelector('.prjas-panel')
  // never on « Confirm »: a key still held down must not confirm
  const field = change?.step === 'pick' ? panel?.querySelector('.prjas-select, .prjed-input, .prjsv-text') : null
  const target = change === null ? at.kind.opener(at) : field ?? panel
  target?.focus()
}

async function reread (said, viewId = null) {
  await load(said, viewId)
  if (document.activeElement === document.body) ui.title.focus({ preventScroll: true })
}

function start (kind, id, details) {
  letGo()
  flash = null
  change = { kind, step: 'pick', id, preview: null, expired: false, timer: 0, ...details }
  showStep('')
}

async function askPreview () {
  const asked = change
  if (asked?.step !== 'pick') return
  const { kind } = asked
  const request = kind.request(asked)
  if (request === null) return
  asked.step = 'previewing'
  asked.expired = false
  asked.said = null
  showStep(kind.words.previewing)
  const answer = await ask({ action: 'preview', ...request })
  if (answer === null) return
  const { body } = answer
  const preview = body && typeof body.token === 'string' && body.token !== '' && isNumber(body.expiresAt) ? kind.accept(body, asked, request) : null
  if (preview === null && kind.refuse) return kind.refuse(asked, answer)
  if (preview === null) return reread(['gold', answer.refused ? kind.words.refused : kind.words.noPreview])
  showPreview(asked, preview, body)
}

function showPreview (asked, preview, { token, expiresAt }) {
  asked.step = 'preview'
  asked.preview = { ...preview, token, expiresAt }
  asked.timer = setTimeout(() => expire(asked), Math.min(MAX_DELAY_MS, Math.max(0, expiresAt - Date.now())))
  showStep(asked.kind.words.check)
}

/** Back to the choice or the form: the server no longer takes this preview. */
function expire (asked) {
  if (asked !== change || asked.step !== 'preview') return
  clearTimeout(asked.timer)
  asked.step = 'pick'
  asked.preview = null
  asked.expired = true
  showStep(asked.kind.words.expired)
}

async function confirmChange (event) {
  const asked = change
  // the second click of a double click on « Preview » may land here
  if (asked?.step !== 'preview' || event.detail > 1) return
  if (Date.now() >= asked.preview.expiresAt) return expire(asked)
  const { kind } = asked
  clearTimeout(asked.timer)
  asked.step = 'confirming'
  showStep(kind.words.confirming)
  const answer = await ask({ action: 'confirm', token: asked.preview.token, confirm: true })
  if (answer === null) return
  if (answer.refused) return reread(['red', kind.reason ? [kind.words.refused, `${kind.reason(answer.error)} ${t.suggest.nothingSaved}`] : kind.words.refused], viewBehind(asked))
  if (!answer.body || !kind.done(asked, answer.body)) return reread(['gold', kind.words.unknown], viewBehind(asked))
  return reread(['green', kind.words.saved], kind === VIEW || kind === MANAGE ? answer.body.id : null)
}

/** Gives the preview back to the server. True once it is acknowledged; otherwise the page has moved on or was read again. */
async function withdraw (asked) {
  clearTimeout(asked.timer)
  asked.step = 'cancelling'
  showStep(asked.kind.words.cancelling)
  const answer = await ask({ action: 'cancel', token: asked.preview.token })
  if (answer === null) return false
  if (answer.body) return true
  await reread(['gold', asked.kind.words.notCancelled], viewBehind(asked))
  return false
}

async function cancelChange () {
  const asked = change
  if (asked === null || isBusy()) return
  if (asked.step === 'preview' && !(await withdraw(asked))) return
  letGo()
  showStep(asked.kind.words.cancelled, asked)
}

/** From the preview back to the form, with what was typed. */
async function amendChange () {
  const asked = change
  if (asked?.step !== 'preview' || !(await withdraw(asked))) return
  asked.step = 'pick'
  asked.preview = null
  showStep('')
}

// ── Assignments ──

/** A person as the preview gives them: null for nobody, undefined when unreadable. A bare id takes its name from the list received. */
function personOf (value) {
  if (value === null) return null
  if (typeof value === 'string' && !isBlank(value)) return data.assignments.people.find((p) => p.id === value) ?? { id: value, name: '' }
  if (!isPlain(value) || typeof value.id !== 'string' || isBlank(value.id)) return undefined
  return { id: value.id, name: typeof value.name === 'string' ? value.name : '' }
}

/** The preview, or null when it is not exactly the change that was asked for. */
function acceptPerson (body, asked) {
  const before = personOf(body.before)
  const after = personOf(body.after)
  if (body.field !== asked.field || body.id !== asked.id || before === undefined || after === undefined || (after?.id ?? null) !== asked.choice) return null
  return { before, after }
}

function startAssign (record, field) {
  if (isHeld()) return
  const current = isBlank(record.values[field]) ? null : record.values[field]
  start(ASSIGN, record.id, { field, current, choice: current })
}

function assignRequest ({ id, field, current, choice: person }) {
  return person === current ? null : { id, field, person }
}

function assignOpener ({ id, field }) {
  return [...ui.content.querySelectorAll('.prjas-slot')].find((s) => s.dataset.prjasId === id && s.dataset.prjasField === field)?.querySelector('.prjas-open')
}

// ── Forms ──

/** Spaces may group the thousands. The comma is a decimal sign in French only: in English it would turn 1,000 into 1. */
const NUMBER = lang === 'fr' ? /^[+-]?(\d+|\d{1,3}(\s\d{3})+)([.,]\d+)?$/ : /^[+-]?(\d+|\d{1,3}(\s\d{3})+)(\.\d+)?$/

function isDate (value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/** A value the form could not show as it is must not be replaced unseen. */
function isReadable (key, value) {
  if (isBlank(value)) return true
  return NUMERIC.includes(key) ? isNumber(value) : key.endsWith('_date') ? isDate(value) : typeof value === 'string'
}

/** The fields the form offers, none when the action is not allowed. To change a record, they must also be present in it, even empty. The customer is chosen from a list, so not without one. */
function editableKeys (object, op, record) {
  const keys = data.edits[object][op].filter((k) => k !== 'customer' || data.customers !== null)
  if (op === 'create') return REQUIRED[object].every((k) => keys.includes(k)) ? keys.filter((k) => k !== 'project') : []
  return keys.filter((k) => k !== 'project' && has(record, k) && isReadable(k, record.values[k]))
}

const isEditing = (object, op, id) => change?.kind === EDIT && change.object === object && change.op === op && change.id === id
/** What the record holds now: null when empty, and for a record that does not exist yet. */
const original = ({ record }, key) => record === null || isBlank(record.values[key]) ? null : record.values[key]

function startEdit (object, op, record, event) {
  // the second click of a double click on « Cancel » may land here
  if (isHeld() || event.detail > 1) return
  const keys = editableKeys(object, op, record)
  if (keys.length === 0) return
  start(EDIT, record?.id ?? null, { object, op, record, project: object === 'project_task' && op === 'create' ? selected : null, keys, draft: {}, inputs: {}, loaded: null })
  // a status that arrives with its text is not read out: the one of the page says it
  ui.live.textContent = hintsOf(change).join(' ')
}

/** What a field holds, `{ value }`, where null means empty and is never 0, or `{ error }`. */
function readField (key, input) {
  if (input.validity.badInput) return { error: t.edit.invalid.date }
  if (input instanceof HTMLSelectElement) return { value: input.value === '' ? null : input.value }
  const text = input.value.trim()
  if (text === '') return key === 'title' ? { error: t.edit.invalid.title } : { value: null }
  if (key === 'currency' && !/^[A-Z]{3}$/.test(text)) return { error: t.edit.invalid.currency }
  if (NUMERIC.includes(key)) {
    const value = NUMBER.test(text) ? Number(text.replace(/\s/g, '').replace(',', '.')) : NaN
    if (key === 'progress' && (value < 0 || value > 100)) return { error: t.edit.invalid.progress }
    return isNumber(value) ? { value } : { error: t.edit.invalid.number }
  }
  if (key.endsWith('_date') && !isDate(text)) return { error: t.edit.invalid.date }
  return { value: text }
}

/** A date typed in part has no draft, but it is no longer what the record holds. */
const isTouched = ({ draft, inputs }, key) => Object.hasOwn(draft, key) || inputs[key].validity.badInput

/** The ids of the rules that apply. Each field is evaluated alone, so that one the engine cannot read only loses its own hints. */
function matching ({ object, keys }, event, before, after) {
  const hints = data.hints[object]
  if (hints === null) return []
  return keys.flatMap((key) => {
    try {
      const result = evaluateRules({ ...hints, event, before, after, readable: [key] })
      return result.ok ? result.effects.map((effect) => effect.id) : []
    } catch {
      return []
    }
  })
}

/**
 * What the rules say about the form as it stands, in their order and once per message.
 * A hint of the opening stays as long as its condition holds; one about a change, as long as the field differs from the record and its condition holds.
 */
function hintsOf (asked) {
  const before = Object.fromEntries(asked.keys.map((key) => [key, original(asked, key)]))
  // a field that holds an error has no value, which the engine refuses
  const after = Object.fromEntries(asked.keys.map((key) => [key, isTouched(asked, key) ? readField(key, asked.inputs[key]).value : before[key]]))
  const loaded = matching(asked, 'load', null, after)
  asked.loaded ??= loaded
  const ids = [...loaded.filter((id) => asked.loaded.includes(id)), ...matching(asked, 'change', before, after)]
  return ids.length === 0 ? [] : [...new Set(data.hints[asked.object].rules.filter((rule) => ids.includes(rule.id)).map((rule) => rule.message))]
}

/** Marks a field as wrong and says why, or takes the mark away. */
function markField (key, input, error) {
  const line = $(`prjed-error-${key}`)
  line.textContent = error ?? ''
  line.hidden = error === undefined
  if (error === undefined) input.removeAttribute('aria-invalid')
  else input.setAttribute('aria-invalid', 'true')
}

/** The fields that were changed, and only them, or null after saying in the form what prevents the preview. */
function editRequest ({ object, op, id, project, draft, inputs, record }) {
  const values = {}
  let wrong = null
  for (const [key, input] of Object.entries(inputs)) {
    const touched = isTouched({ draft, inputs }, key) || (op === 'create' && key === 'title')
    const { value, error } = touched ? readField(key, input) : { value: original({ record }, key) }
    markField(key, input, error)
    if (error !== undefined) wrong ??= input
    else if (value !== original({ record }, key)) values[key] = value
  }
  if (wrong) {
    wrong.focus()
    return null
  }
  if (Object.keys(values).length === 0) {
    ui.main.querySelector('.prjed-unchanged').hidden = false
    ui.live.textContent = t.edit.unchanged
    return null
  }
  if (op === 'update') return { object, op, id, values }
  return { object, op, values: project === null ? values : { ...values, project } }
}

/** The preview, or null when it is not exactly the change that was asked for. The names of the customers are the server's: one it does not give is not looked up here. */
function acceptEdit ({ object, op, id, before, after, customerNames }, asked, request) {
  const keys = Object.keys(request.values)
  const holds = (side, expected) => isPlain(side) && Object.keys(side).length === expected.length &&
    expected.every((k) => Object.hasOwn(side, k) && (side[k] === null || typeof side[k] === 'string' || isNumber(side[k])))
  if (object !== asked.object || op !== asked.op || id !== asked.id) return null
  if (!holds(before, op === 'create' ? [] : keys) || !holds(after, keys) || keys.some((k) => after[k] !== request.values[k])) return null
  const nameOn = (side) => isPlain(customerNames) && typeof customerNames[side] === 'string' ? customerNames[side] : ''
  return { before, after, customerNames: { before: nameOn('before'), after: nameOn('after') } }
}

/** Whether the answer names the record that was saved. A new project is then the one to open; a task shows in its project, already open. */
function editDone ({ object, op, id }, body) {
  if (typeof body.id !== 'string' || isBlank(body.id) || (op === 'update' && body.id !== id)) return false
  if (object === 'project') selected = body.id
  return true
}

function editOpenerOf ({ object, op, id }) {
  return [...ui.main.querySelectorAll('.prjed-open')].find((b) => b.dataset.prjedObject === object && b.dataset.prjedOp === op && (b.dataset.prjedId ?? null) === id)
}

// ── Views: asking Kaby for one, opening a saved one ──

const reasonOf = (error) => Object.hasOwn(t.suggest.reasons, error) ? t.suggest.reasons[error] : t.suggest.reasons.other

function startView (event) {
  // the second click of a double click on « Cancel » may land here
  if (isHeld() || data.views === null || event.detail > 1) return
  // the projects are read again before the preview: an open view would no longer go with them
  shown = null
  start(VIEW, null, { text: '', said: null })
}

/** Back to the request, as it was typed, saying why there is no preview. What the server still holds or computes is given up. */
function restartView (asked, said) {
  start(VIEW, null, { text: asked.text, said })
  ui.live.textContent = said
}

async function askView () {
  const asked = change
  if (asked?.kind !== VIEW || asked.step !== 'pick' || isBlank(asked.text)) return
  asked.step = 'previewing'
  asked.expired = false
  asked.said = null
  showStep(t.suggest.previewing)
  const answer = await ask({ action: 'preview', text: asked.text.trim() })
  if (answer === null) return
  const { body } = answer
  if (!body) {
    if (['forbidden', 'unsupported-schema'].includes(answer.error)) return reread(['red', [t.suggest.refused, `${reasonOf(answer.error)} ${t.suggest.nothingSaved}`]])
    return restartView(asked, answer.refused || answer.error !== '' ? reasonOf(answer.error) : t.suggest.noPreview.join('. '))
  }
  if (typeof body.token !== 'string' || body.token === '' || !isNumber(body.expiresAt)) return restartView(asked, t.suggest.reasons.mismatch)
  // from here on, giving up also gives the token back
  asked.preview = { token: body.token }
  // the projects may have changed while Kaby was thinking: the preview must not show old values
  const mine = ticket
  const current = new AbortController()
  controller = current
  const outcome = await readProjects(current)
  if (mine !== ticket || asked !== change) return
  controller = null
  if (outcome.error || outcome.data.views === null) return reread(['gold', t.suggest.noPreview])
  data = outcome.data
  trimFilters()
  const preview = acceptView(body, data.projects)
  if (preview === null) return restartView(asked, t.suggest.reasons.mismatch)
  showPreview(asked, preview, body)
}

/** Stops Kaby and keeps the request or, when nothing is being prepared, closes the form. */
function leaveView (event) {
  const asked = change
  // the second click of a double click on « Stop » may land on « Cancel », which would lose the request
  if (asked?.kind !== VIEW || event.detail > 1) return
  if (asked.step === 'previewing') restartView(asked, t.suggest.stopped)
  else cancelChange()
}

function showAll () {
  shown = null
  flash = null
  render()
  ui.tools.querySelector('.prjsv-select')?.focus()
}

// ── The open view, shared: its name, a copy, its place in the bar of Tables ──

const isNamed = (op) => op === 'rename' || op === 'duplicate'

function manageReason (error) {
  return Object.hasOwn(t.manage.reasons, error) ? t.manage.reasons[error] : reasonOf(error)
}

/** Opens the form of a name. Pinning has nothing to type: its preview is asked for at once. */
function startManage (op, event) {
  // the second click of a double click on « Cancel » may land here
  if (isHeld() || !shown?.management || event.detail > 1) return
  const { id, view, management } = shown
  const copy = t.manage.copyOf(view.name)
  const name = op !== 'duplicate' ? view.name : copy.length > MAX_VIEW_NAME ? '' : copy
  start(MANAGE, id, { op, ...management, current: view.name, name, said: null, input: null })
  if (!isNamed(op)) askPreview()
}

/** The change asked for, or null after saying in the form what is wrong with the name. */
function manageRequest ({ id, op, revision, current, name: typed, input }) {
  const request = { action: 'manage', id, revision, op }
  if (!isNamed(op)) return request
  const name = typed.trim()
  const { empty, long, same } = t.manage.invalid
  const error = name === '' ? empty : name.length > MAX_VIEW_NAME ? long : name === current ? same : undefined
  markField('name', input, error)
  if (error === undefined) return { ...request, name }
  input.focus()
  return null
}

/** The preview, or null when it is not exactly the change that was asked for, on the view as it was shown. */
function acceptManage (body, asked, request) {
  const preview = acceptView(body, data.projects)
  const { impact } = body
  if (preview === null || !isPlain(impact) || impact.id !== asked.id || impact.op !== asked.op) return null
  const holds = (side, name, pinned) => isPlain(side) && side.name === name && side.pinned === pinned
  const name = request.name ?? asked.current
  // a copy is never pinned, and a new name leaves the view where it is
  const pinned = asked.op === 'rename' ? asked.pinned : asked.op === 'pin'
  if (!holds(impact.before, asked.current, asked.pinned) || !holds(impact.after, name, pinned) || preview.view.name !== name) return null
  return { ids: preview.ids, before: { name: asked.current, pinned: asked.pinned }, after: { name, pinned } }
}

/** Says why there is no preview: in the form when another name may do, else over the view, read again. */
function refuseManage (asked, { body, refused = false, error = '' }) {
  // giving up also gives back the token of a preview that cannot be shown
  if (typeof body?.token === 'string' && body.token !== '') asked.preview = { token: body.token }
  if (refused && isNamed(asked.op) && NAME_ERRORS.includes(error)) {
    const { op, revision, pinned, current, name } = asked
    const said = manageReason(error)
    start(MANAGE, asked.id, { op, revision, pinned, current, name, said, input: null })
    ui.live.textContent = said
    return
  }
  return reread(refused || error !== '' ? ['red', [t.manage.refused, `${manageReason(error)} ${t.suggest.nothingSaved}`]] : ['gold', t.manage.noPreview], asked.id)
}

/** Whether the answer names the view to open: the same one, or the copy. */
function manageDone ({ id, op }, body) {
  return typeof body.id === 'string' && !isBlank(body.id) && (body.id === id) === (op !== 'duplicate')
}

// ── Preferences: the favorites and the startup view of this person ──

const isFavorite = (project) => data.preferences !== null && data.preferences.favorites.has(project.id)
/** The option of the startup select: '' for the list, which is also what the page shows without any choice. */
const startKey = (start) => start === null || start.mode === 'list' ? '' : start.view === undefined ? `mode:${start.mode}` : `view:${start.view}`
/** Whether the answer holds what was asked for. */
const isKept = ({ favorites, start }, { action, id, value }) => action === 'favorite' ? favorites.has(id) === value : startKey(start) === startKey(value)

/** Shows the preferences as they are now. The control used is drawn again, and keeps the focus unless the person has moved on. */
function showPreferences (said, action) {
  render()
  ui.live.textContent = said
  if (document.activeElement === document.body) (ui.main.querySelector(action === 'favorite' ? '.prjpf-star' : '.prjpf-select') ?? ui.title).focus({ preventScroll: true })
}

/** Saves one preference, `{ action, id, value }` or `{ action, value }`, with a single request. Without a clear agreement, the page is read again, rights included. */
async function savePreference (request, said) {
  if (phase !== 'ready' || data.preferences === null || saving !== null || change !== null || keepsDraft()) return
  const mine = ticket
  const current = new AbortController()
  controller = current
  saving = request
  flash = null
  showPreferences(t.prefs.saving, request.action)
  const timer = setTimeout(() => current.abort(), TIMEOUT_MS)
  let kept = null
  let error = ''
  try {
    const response = await send(PREFERENCES_ENDPOINT, { ...request, revision: data.preferences.revision }, { signal: current.signal })
    let body = null
    try { body = await response.json() } catch { /* no JSON: the status decides */ }
    if (response.ok && body?.ok === true) kept = acceptPreferences(body.preferences)
    else error = errorOf(response, body)
  } catch { /* no answer: nobody knows what was saved */ } finally {
    clearTimeout(timer)
  }
  if (mine !== ticket) return
  controller = null
  saving = null
  if (kept === null || !isKept(kept, request)) {
    const refused = Object.hasOwn(t.prefs.reasons, error)
    return reread(refused ? ['red', [t.prefs.notSaved, t.prefs.reasons[error]]] : ['gold', t.prefs.unknown], shown?.id ?? null)
  }
  data.preferences = kept
  showPreferences(said, request.action)
}

// ── Values ──

const has = (record, key) => Object.hasOwn(record.values, key)
const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
const plain = (v) => typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? numbers.format(v) : t.unreadable
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v)
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** A budget that is absent or empty has no label anywhere on the page. */
const shows = (record, key) => has(record, key) && (key !== 'budget' || !isBlank(record.values.budget))
const titleOf = (record) => !has(record, 'title') ? t.noTitle : isBlank(record.values.title) ? t.untitled : plain(record.values.title)
/** The name of a customer the person may see, else nothing: the id then stands alone. */
const customerName = (id) => data.customers?.find((c) => c.id === id)?.name ?? ''

function choice (value) {
  const key = plain(value).toLowerCase().replace(/[\s-]+/g, '_')
  if (!Object.hasOwn(CHOICES, key)) return { tone: 'mut', label: plain(value) }
  const [tone, en, fr] = CHOICES[key]
  return { tone, label: lang === 'fr' ? fr : en }
}

function dateText (value) {
  const parts = typeof value === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim()) : null
  if (parts === null) return plain(value)
  const date = new Date(`${parts[0]}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? plain(value) : dates.format(date)
}

// ── Page pieces ──

function el (tag, attributes, ...children) {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes ?? {})) node.setAttribute(name, value)
  node.append(...children)
  return node
}

function icon (name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use')
  svg.setAttribute('aria-hidden', 'true')
  use.setAttribute('href', `#i-${name}`)
  svg.append(use)
  return svg
}

/** Drawn here, since the page has no symbol for it. The style fills it when its button is pressed. */
function starIcon () {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('viewBox', '0 0 24 24')
  path.setAttribute('d', 'M12 3L14.8 8.7L21 9.6L16.5 14L17.6 20.2L12 17.3L6.4 20.2L7.5 14L3 9.6L9.2 8.7Z')
  svg.append(path)
  return svg
}

function tag (value) {
  const { tone, label } = choice(value)
  return el('span', { class: `tag tone-${tone}` }, label)
}

function amount (values) {
  const { budget, currency } = values
  if (!isNumber(budget)) return plain(budget)
  if (typeof currency !== 'string' || isBlank(currency)) return el('span', { class: 'amount' }, numbers.format(budget), el('small', null, t.noCurrency))
  const unit = currency.trim()
  if (!/^[a-z]{3}$/i.test(unit)) return `${numbers.format(budget)} ${unit}`
  return new Intl.NumberFormat(locale, { style: 'currency', currency: unit, maximumSignificantDigits: 17 }).format(budget)
}

/** The bar stops at its ends, the figure beside it is the one received. */
function bar (value) {
  if (!isNumber(value)) return plain(value)
  const progress = el('progress', { max: '100', value: String(Math.min(100, Math.max(0, value))), 'aria-label': t.fields.progress })
  return el('div', { class: 'progress' }, progress, percents.format(value / 100))
}

function valueNode (record, key) {
  const value = record.values[key]
  if (isBlank(value)) return el('span', { class: 'muted' }, '—')
  if (key === 'status' || key === 'health') return tag(value)
  if (key === 'progress') return bar(value)
  if (key === 'budget') return amount(record.values)
  if (key === 'customer' && !isBlank(customerName(value))) return personNode({ id: value, name: customerName(value) })
  if (key.endsWith('_date')) return dateText(value)
  return plain(value)
}

const message = ([title, text]) => el('div', { class: 'empty' }, el('h2', null, title), el('p', null, text))
const notice = (tone, [title, text]) => el('div', { class: `notice tone-${tone}` }, el('b', null, title), ` · ${text}`)

// ── The list ──

function searchText (project) {
  const words = SEARCHED.filter((k) => !isBlank(project.values[k])).map((k) => k === 'status' || k === 'health' ? choice(project.values[k]).label : plain(project.values[k]))
  return norm([...words, customerName(project.values.customer)].join('\n'))
}

/** The choices of a filter, `[label, value]`, once per label: the usual ones first, then the others received. None when no project has a value, which leaves nothing to filter. */
function choicesOf (key) {
  const values = data.projects.map((p) => p.values[key]).filter((v) => !isBlank(v))
  if (values.length === 0) return []
  // the value being filtered stays, even when the last project that had it has changed
  if (filters[key] !== '') values.push(filters[key])
  const received = new Map(values.map((v) => [choice(v).label, plain(v)]))
  const usual = OPTIONS.project[key].map((v) => [choice(v).label, v]).filter(([label]) => received.has(label))
  // a Map keeps the first place and the last value of a label: the usual ones win both
  return [...new Map([...usual, ...received, ...usual])]
}

/** What a project is sorted on, or null when it has nothing to compare. */
function sortValue (project, key) {
  const value = project.values[key]
  if (key === 'progress') return isNumber(value) ? value : null
  return isBlank(value) ? null : plain(value)
}

const sortsOf = () => SORTS.filter((key) => data.projects.some((p) => sortValue(p, key) !== null))

/** The projects in the chosen order, those with nothing to compare last. */
function sorted (projects) {
  const key = filters.sort
  if (key === '') return projects
  const known = projects.filter((p) => sortValue(p, key) !== null)
  known.sort((a, b) => key === 'progress' ? sortValue(b, key) - sortValue(a, key) : names.compare(sortValue(a, key), sortValue(b, key)))
  return [...known, ...projects.filter((p) => sortValue(p, key) === null)]
}

const isFiltered = () => filters.favorites || FILTERS.some((key) => filters[key] !== '')
const passes = (project) => (!filters.favorites || isFavorite(project)) && FILTERS.every((key) => filters[key] === '' || (!isBlank(project.values[key]) && choice(project.values[key]).label === choice(filters[key]).label))

/** Shows the list again after a search, a filter or another view. The bar stays in place, and so does the focus. */
function relist () {
  if (phase !== 'ready' || selected !== null || shown !== null) return
  markBar()
  ui.content.replaceChildren(listView())
}

function resetView () {
  clearFilters()
  for (const select of ui.tools.querySelectorAll('.prjvw-select')) select.value = ''
  relist()
  // the button is now disabled, and would lose the focus
  ui.tools.querySelector('.prjvw-mode[aria-pressed="true"]').focus()
}

function pickNode (key, label, choices) {
  const select = el('select', { class: 'prjvw-select', 'data-prjvw-filter': key, autocomplete: 'off' }, ...choices.map(([text, value]) => el('option', { value }, text)))
  select.value = filters[key]
  select.addEventListener('change', () => {
    filters[key] = select.value
    relist()
  })
  return el('label', { class: 'prjvw-pick' }, el('span', null, label), select)
}

/** Lists the favorites only, in a list to spread: empty when the person has no preferences here. */
function favoritesFilter () {
  if (data.preferences === null) return []
  const node = el('button', { type: 'button', class: 'plain prjpf-only' }, starIcon(), t.prefs.only)
  node.addEventListener('click', () => {
    filters.favorites = !filters.favorites
    relist()
  })
  return [node]
}

/** The view, the filters, the sort and the way back. A field that is not received has no control. */
function viewBar () {
  const modes = MODES.filter((name) => name !== 'calendar' || hasDueDates()).map((name) => {
    const node = el('button', { type: 'button', class: 'prjvw-mode', 'data-prjvw-mode': name }, t.view[name])
    node.addEventListener('click', () => {
      mode = name
      relist()
    })
    return node
  })
  const picks = FILTERS.map((key) => [key, choicesOf(key)]).filter(([, choices]) => choices.length > 0).map(([key, choices]) => pickNode(key, t.fields[key], [[t.view.all, ''], ...choices]))
  const sorts = sortsOf()
  if (sorts.length > 0) picks.push(pickNode('sort', t.view.sort, [[t.view.received, ''], ...sorts.map((key) => [t.view.sorts[key], key])]))
  const reset = el('button', { type: 'button', class: 'plain prjvw-reset', 'aria-label': t.view.resetLabel }, t.view.reset)
  reset.addEventListener('click', resetView)
  return el('div', { class: 'prjvw-bar' }, el('div', { class: 'prjvw-modes', role: 'group', 'aria-label': t.view.label }, ...modes), ...picks, ...favoritesFilter(), reset)
}

/** Says in the bar which view is shown, and whether there is something to reset. */
function markBar () {
  for (const node of ui.tools.querySelectorAll('.prjvw-mode')) node.setAttribute('aria-pressed', String(node.dataset.prjvwMode === mode))
  ui.tools.querySelector('.prjpf-only')?.setAttribute('aria-pressed', String(filters.favorites))
  ui.tools.querySelector('.prjvw-reset').disabled = query === '' && filters.sort === '' && !isFiltered()
}

/** Opens a project, on one of its tasks when it is reached from the calendar. */
function open (id, task = null) {
  flash = null
  selected = id
  origin = task
  render()
  window.scrollTo(0, 0)
  ui.title.focus({ preventScroll: true })
  if (task === null) return
  const line = taskNode(task)
  line?.setAttribute('tabindex', '-1')
  line?.focus()
}

/** One level up: the place left last, or the list. */
function close () {
  if (isLinkHeld()) {
    ui.live.textContent = t.nav.held
    return
  }
  if (keepsDraft()) return
  if (trail.length > 0) return stepBack()
  const id = selected
  const task = origin
  flash = null
  selected = null
  origin = null
  render()
  // the row or the card, depending on the view, or the task in the calendar
  const row = [...ui.content.querySelectorAll('[data-id]')].find((r) => r.dataset.id === id)
  const target = (task === null ? null : taskNode(task)) ?? row?.querySelector('button') ?? ui.title
  target.focus()
}

// ── From a project to its tasks, its customer and their other projects ──

const kindOf = (place) => place.sheet?.kind ?? 'project'
const idOf = (place) => place.sheet?.id ?? place.selected
const taskOf = (id) => data.tasks.find((task) => task.id === id)
const nameOf = (place) => kindOf(place) === 'task' ? titleOf(taskOf(idOf(place))) : kindOf(place) === 'customer' ? customerName(idOf(place)) : parentTitle(idOf(place))
/** A link never gives up what was typed, nor a preview or a request under way. */
const isLinkHeld = () => change !== null || saving !== null

function showPlace (place) {
  flash = null
  selected = place.selected
  origin = place.origin
  sheet = place.sheet
  render()
}

/** Opens what a link leads to. A place already on the way is returned to instead of being added again. */
function follow (kind, id, event) {
  // the second click of a double click may land on a link of the page it has just opened
  if (phase !== 'ready' || selected === null || event.detail > 1) return
  if (isLinkHeld()) {
    ui.live.textContent = t.nav.held
    return
  }
  if (keepsDraft()) return
  const known = trail.findIndex((place) => kindOf(place) === kind && idOf(place) === id)
  const target = known !== -1 ? trail[known] : kind === 'project' ? { selected: id, origin: null, sheet: null } : { selected, origin, sheet: { kind, id } }
  trail = known !== -1 ? trail.slice(0, known) : [...trail, { selected, origin, sheet }]
  showPlace(target)
  window.scrollTo(0, 0)
  ui.title.focus({ preventScroll: true })
}

/** Back to the place left last, on the link that was followed there. */
function stepBack () {
  const left = { selected, sheet }
  const place = trail.at(-1)
  trail = trail.slice(0, -1)
  showPlace(place)
  const link = [...ui.content.querySelectorAll(`.prjnav-${kindOf(left)}`)].find((node) => node.dataset.prjnavId === idOf(left))
  ;(link ?? ui.title).focus()
}

function linkNode (kind, id, label) {
  // not `disabled`, which would dim the names and lose the focus
  const node = el('button', { type: 'button', class: `prjnav-link prjnav-${kind}`, 'data-prjnav-id': id, 'aria-disabled': String(isLinkHeld()) }, el('bdi', null, label))
  node.addEventListener('click', (event) => follow(kind, id, event))
  return node
}

/** A task where it is shown: its button in the calendar, or its line in the open project. */
const taskNode = (id) => [...ui.content.querySelectorAll('[data-prjcal-task]')].find((node) => node.dataset.prjcalTask === id)

const nameButton = (project) => el('button', { type: 'button', class: 'name' }, icon('folder'), el('span', null, titleOf(project)))

function cardOf (project, keys) {
  const facts = keys.filter((key) => shows(project, key)).map((key) => el('div', { 'data-prjvw-field': key }, el('dt', null, t.fields[key]), el('dd', null, valueNode(project, key))))
  const card = el('li', { class: 'prjvw-card', 'data-id': project.id }, nameButton(project), ...(facts.length ? [el('dl', { class: 'prjvw-facts' }, ...facts)] : []))
  // as for a row, the click of the button comes up to the card
  card.addEventListener('click', () => open(project.id))
  return card
}

function rowOf (project, columns) {
  const cells = columns.map((key) => {
    if (key === 'title') return el('td', { role: 'cell' }, nameButton(project))
    // an absent value leaves the cell empty: no dash, which would say the field is there
    return el('td', { role: 'cell', 'data-label': t.fields[key] }, ...(shows(project, key) ? [valueNode(project, key)] : []))
  })
  const row = el('tr', { role: 'row', 'data-id': project.id }, ...cells)
  // the click of the button, by mouse or keyboard, comes up to the row
  row.addEventListener('click', () => open(project.id))
  return row
}

// the role is said again because some browsers forget a list without bullets
const cardsOf = (projects, keys, label) => el('ul', { class: 'prjvw-cards', role: 'list', 'aria-label': label }, ...projects.map((p) => cardOf(p, keys)))

function tableOf (projects, columns, label) {
  const heads = columns.map((key) => el('th', { role: 'columnheader', scope: 'col' }, t.fields[key]))
  // roles are said again because the narrow layout changes `display`, which makes some browsers forget the table
  return el('table', { class: 'grid', role: 'table', 'aria-label': label },
    el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' }, ...heads)),
    el('tbody', { role: 'rowgroup' }, ...projects.map((p) => rowOf(p, columns))))
}

/** The summary, then the projects it is about, without anything around them. */
function withSummary (projects, node) {
  const both = document.createDocumentFragment()
  both.append(...summarySection({ scope: 'list', projects, tasks: data.tasks }), node)
  return both
}

function listView () {
  const words = norm(query.trim())
  const found = sorted(data.projects.filter((p) => passes(p) && (words === '' || searchText(p).includes(words))))
  const total = data.projects.length
  ui.count.textContent = found.length === total ? String(total) : `${found.length} / ${total}`
  ui.live.textContent = t.count(found.length)
  if (total === 0) return message(t.none)
  if (filters.favorites && !data.projects.some(isFavorite)) return message(t.prefs.noFavorites)
  if (found.length === 0) return message(isFiltered() ? t.noMatchFiltered : t.noMatch)
  if (mode === 'cards') return withSummary(found, cardsOf(found, CARD, t.title))
  if (mode === 'calendar') return calendarView(found)
  // the columns come from every project received, so that they do not move while searching
  return withSummary(found, tableOf(found, COLUMNS.filter((key) => key === 'title' || data.projects.some((p) => shows(p, key))), t.title))
}

// ── The calendar of due dates ──

/** Whether the calendar can be offered: a due date, even empty, was received for a task of a project received. */
function hasDueDates () {
  if (data.tasks === null) return false
  const known = new Set(data.projects.map((p) => p.id))
  return data.tasks.some((task) => has(task, 'due_date') && known.has(task.values.project))
}

const pad = (number, length) => String(number).padStart(length, '0')
/** A civil day the calendar can place: years 0001 to 9999. */
const isDay = (value) => isDate(value) && !value.startsWith('0000')
/** Midnight UTC, only ever read and written in UTC, so that the day stays the one received. */
const dayAt = (day) => new Date(`${day}T00:00:00Z`)
/** The day it is for the person, wherever they are. */
function today () {
  const now = new Date()
  return `${pad(now.getFullYear(), 4)}-${pad(now.getMonth() + 1, 2)}-${pad(now.getDate(), 2)}`
}
/** Months are counted one by one since the year 0, so that the neighbours of a month are one step away. */
const monthOf = (day) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1
const monthKey = (count) => `${pad(Math.floor(count / 12), 4)}-${pad(count % 12 + 1, 2)}`
/** The year keeps its four figures: « January 1 » would read as a day. */
const monthLabel = (count) => `${monthNames.format(dayAt(`${monthKey(count)}-01`))} ${monthKey(count).slice(0, 4)}`

/** The tasks of these projects, in the order of the projects: `due` by day, `undated` when the due date is empty, and how many are `unplaced`, their due date being absent or unreadable. */
function tasksByDay (projects) {
  const byProject = new Map(projects.map((p) => [p.id, []]))
  for (const task of data.tasks) byProject.get(task.values.project)?.push(task)
  const due = new Map()
  const undated = []
  let unplaced = 0
  for (const project of projects) {
    for (const task of byProject.get(project.id)) {
      const day = task.values.due_date
      if (isDay(day)) {
        if (!due.has(day)) due.set(day, [])
        due.get(day).push({ task, project })
      } else if (has(task, 'due_date') && isBlank(day)) undated.push({ task, project })
      else unplaced += 1
    }
  }
  return { due, undated, unplaced }
}

/** This month if a task is due in it, else the month of the first due date. */
function firstMonth (due) {
  const now = monthOf(today())
  const days = [...due.keys()].sort()
  return days.length === 0 || days.some((day) => monthOf(day) === now) ? now : monthOf(days[0])
}

/** Shows another month. The button used is drawn again, and keeps the focus. */
function turnTo (count, name) {
  if (count < FIRST_MONTH || count > LAST_MONTH) return
  month = count
  relist()
  ui.content.querySelector(`[data-prjcal-go="${name}"]`)?.focus()
}

function calendarNav (current) {
  const targets = { previous: () => current - 1, today: () => monthOf(today()), next: () => current + 1 }
  const buttons = Object.entries(targets).map(([name, target]) => {
    const node = button(t.calendar.go[name], 'prjcal-go', () => turnTo(target(), name), false)
    node.dataset.prjcalGo = name
    node.setAttribute('aria-label', t.calendar.goLabel[name])
    // not `disabled`, which would lose the focus at the first and the last month
    node.setAttribute('aria-disabled', String(target() < FIRST_MONTH || target() > LAST_MONTH))
    return node
  })
  return el('div', { class: 'prjcal-nav' }, ...buttons)
}

/** One task and its project. A status that is absent or empty is not mentioned. */
function calendarTask ({ task, project }) {
  const { status } = task.values
  const label = [titleOf(task), t.edit.parent(titleOf(project)), ...(isBlank(status) ? [] : [choice(status).label])].join(', ')
  const node = el('button', { type: 'button', class: 'prjcal-task', 'data-prjcal-task': task.id, 'aria-label': label },
    el('span', { class: 'prjcal-title' }, titleOf(task)), el('small', { class: 'prjcal-project' }, titleOf(project)), ...(isBlank(status) ? [] : [tag(status)]))
  node.addEventListener('click', () => open(project.id, task.id))
  return el('li', null, node)
}

const calendarTasks = (entries) => el('ul', { class: 'prjcal-tasks', role: 'list' }, ...entries.map(calendarTask))

/** One cell. The full date is always there for screen readers, and is what the narrow layout shows instead of the figure. */
function dayCell (day, entries, isToday) {
  if (day === null) return el('td', { role: 'cell', class: 'prjcal-out' })
  return el('td', { role: 'cell', class: entries.length ? 'prjcal-day' : 'prjcal-day prjcal-free', 'data-prjcal-day': day, ...(isToday ? { 'aria-current': 'date' } : {}) },
    el('span', { class: 'prjcal-number', 'aria-hidden': 'true' }, String(Number(day.slice(8)))),
    el('span', { class: 'prjcal-date' }, dayNames.format(dayAt(day))),
    ...(entries.length ? [calendarTasks(entries)] : []))
}

/** The month as weeks from Monday to Sunday. The days of the neighbouring months are left blank. The narrow layout turns it into the list of the days that have tasks. */
function monthTable (current, due) {
  const key = monthKey(current)
  const length = [31, 30, 29, 28].find((n) => isDate(`${key}-${n}`))
  const cells = [...Array((dayAt(`${key}-01`).getUTCDay() + 6) % 7).fill(null), ...Array.from({ length }, (_, i) => `${key}-${pad(i + 1, 2)}`)]
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7))
  // 1 January 2024 is a Monday
  const heads = Array.from({ length: 7 }, (_, i) => dayAt(`2024-01-0${i + 1}`)).map((date) => el('th', { role: 'columnheader', scope: 'col', 'aria-label': weekdays.long.format(date) }, weekdays.short.format(date)))
  const now = today()
  // roles are said again because the narrow layout changes `display`, which makes some browsers forget the table
  return el('table', { class: 'prjcal-grid', role: 'table', 'aria-labelledby': 'prjcal-month' },
    el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' }, ...heads)),
    el('tbody', { role: 'rowgroup' }, ...weeks.map((week) => el('tr', { role: 'row' }, ...week.map((day) => dayCell(day, due.get(day) ?? [], day === now))))))
}

function calendarView (projects) {
  const { due, undated, unplaced } = tasksByDay(projects)
  const current = month ?? firstMonth(due)
  // without any due date, the month is not chosen yet: other filters may bring some
  if (due.size > 0) month = current
  const count = (entries) => entries.reduce((sum, [, list]) => sum + list.length, 0)
  const total = count([...due])
  const inMonth = count([...due].filter(([day]) => monthOf(day) === current))
  ui.live.textContent = `${monthLabel(current)}. ${t.calendar.count(inMonth)}`
  const none = [data.truncated ? t.calendar.nonePartial : t.calendar.none, ...(total > 0 ? [t.calendar.others(total)] : [])].join(' ')
  return el('section', { class: 'prjcal-view', 'aria-label': t.calendar.label, 'data-prjcal-month': monthKey(current) },
    el('div', { class: 'prjcal-head' }, el('h2', { class: 'prjcal-month', id: 'prjcal-month' }, monthLabel(current)), calendarNav(current)),
    ...(inMonth === 0 ? [el('p', { class: 'muted prjcal-none' }, none)] : []),
    monthTable(current, due),
    ...(undated.length ? [el('section', { class: 'prjcal-undated' }, el('h2', null, `${t.calendar.undated} · ${undated.length}`), calendarTasks(undated))] : []),
    ...(unplaced > 0 ? [el('p', { class: 'muted prjcal-unplaced' }, t.calendar.unplaced(unplaced))] : []))
}

// ── What a suggested or saved view shows ──

/** The saved views and the button that asks for a new one. */
function savedBar () {
  const children = []
  if (data.views.length > 0) {
    // opening a view reads the page again, which would hide the result of what is being saved
    const select = el('select', { class: 'prjvw-select prjsv-select', autocomplete: 'off', ...(isSaving() ? { disabled: '' } : {}) }, el('option', { value: '' }, t.suggest.all), ...data.views.map((v) => el('option', { value: v.id }, v.name)))
    select.value = shown?.id ?? ''
    select.addEventListener('change', () => select.value === '' ? showAll() : reread(null, select.value))
    children.push(el('label', { class: 'prjvw-pick prjsv-pick' }, el('span', null, t.suggest.pick), select))
  }
  return el('div', { class: 'prjsv-bar' }, ...children, button(t.suggest.open, 'prjsv-ask', startView, isHeld()))
}

/** What the page shows this person first. It says nothing of what is shown now, and does not change it. */
function startBar () {
  const current = data.preferences.unavailableStart ? 'unavailable' : startKey(data.preferences.start)
  const option = (value, label) => el('option', { value }, label)
  const modes = [option('', t.view.list), option('mode:cards', t.view.cards), ...(hasDueDates() ? [option('mode:calendar', t.view.calendar)] : [])]
  const views = (data.views ?? []).map((v) => option(`view:${v.id}`, v.name))
  // the choice saved stays shown when it is not available, but it cannot be chosen again
  const known = [...modes, ...views].some((node) => node.value === current)
  const missing = known ? [] : [el('option', { value: current, disabled: '' }, current === 'mode:calendar' ? t.prefs.missing(t.view.calendar) : t.prefs.missingView)]
  const select = el('select', { class: 'prjpf-select', autocomplete: 'off', 'aria-describedby': 'prjpf-mine', ...(isSaving() ? { disabled: '' } : {}) },
    ...missing, ...modes, ...(views.length ? [el('optgroup', { label: t.prefs.views }, ...views)] : []))
  select.value = current
  select.addEventListener('change', () => {
    const [kind, rest] = [select.value.slice(0, 4), select.value.slice(5)]
    savePreference({ action: 'start', value: select.value === '' ? null : { [kind]: rest } }, t.prefs.started)
  })
  return el('div', { class: 'prjpf-bar' }, el('label', { class: 'prjvw-pick prjpf-start' }, el('span', null, t.prefs.start), select), el('small', { id: 'prjpf-mine' }, t.prefs.mine))
}

const inOrder = (ids) => {
  const byId = new Map(data.projects.map((p) => [p.id, p]))
  return ids.map((id) => byId.get(id))
}

/** One condition in full: nothing is rounded, and no currency is added to an amount. */
function conditionNode ({ k, v }) {
  const value = OPTIONS.project[k]?.includes(v) ? choice(v).label : isNumber(v) ? numbers.format(v) : v
  return el('li', { 'data-prjsv-condition': k }, `${editLabel(k)}${t.suggest.colon}`, el('bdi', { class: 'prjed-text' }, value))
}

const partNode = (part, ...children) => el('div', { 'data-prjsv-part': part }, el('dt', null, t.suggest.parts[part]), el('dd', null, ...children))

/** The criteria and the sort of a view, in words. */
function rulesOf ({ filter, sorts }) {
  const conditions = filter.items.length === 0 ? [t.suggest.noFilter] : [...(filter.items.length > 1 ? [t.suggest.every] : []), el('ul', { class: 'prjsv-lines' }, ...filter.items.map(conditionNode))]
  const order = sorts.length === 0 ? [t.view.received] : [el('ol', { class: 'prjsv-lines' }, ...sorts.map(({ k, dir }) => el('li', { 'data-prjsv-sort': k }, `${t.fields[k]}${t.suggest.colon}${t.suggest.dirs[dir]}`)))]
  return [partNode('filter', ...conditions), partNode('sorts', ...order)]
}

function savedView () {
  const { view, ids } = shown
  ui.count.textContent = String(ids.length)
  ui.live.textContent = `${view.name}. ${t.count(ids.length)}`
  const head = el('div', { class: 'prjsv-head' }, el('h2', { class: 'prjsv-name', dir: 'auto' }, view.name), button(t.suggest.back, 'prjsv-all', showAll))
  const projects = inOrder(ids)
  const body = projects.length === 0 ? message(t.suggest.nothing)
    : view.kind === 'cards' ? cardsOf(projects, view.columns.filter((key) => key !== 'title'), view.name) : tableOf(projects, view.columns, view.name)
  // a view says nothing of the tasks, and neither does its summary
  const summary = projects.length === 0 ? [] : summarySection({ scope: 'list', projects, tasks: null }, view.columns)
  return el('section', { class: 'prjsv-view', 'data-prjsv-id': shown.id, 'data-prjsv-kind': view.kind }, head, ...manageBar(), el('dl', { class: 'prjas-change prjed-new prjsv-rules' }, ...rulesOf(view)), ...summary, body)
}

function viewForm (asked) {
  const busy = isBusy()
  const said = asked.said ?? (asked.expired ? t.assign.expired : null)
  const text = el('textarea', { class: 'prjsv-text', rows: '4', maxlength: String(MAX_REQUEST), autocomplete: 'off', 'aria-describedby': 'prjsv-example prjsv-sent', ...(busy ? { disabled: '' } : {}) })
  text.value = asked.text
  const preview = button(t.suggest.preview, 'prjas-main prjas-preview', askView, busy || isBlank(asked.text))
  text.addEventListener('input', () => {
    if (asked !== change || asked.step !== 'pick') return
    asked.text = text.value
    preview.disabled = isBlank(asked.text)
  })
  return [
    el('h2', null, t.suggest.title),
    ...(said === null ? [] : [el('p', { class: 'prjsv-said' }, said)]),
    el('label', { class: 'prjas-label' }, t.suggest.request, text),
    el('p', { class: 'prjas-hint', id: 'prjsv-example' }, t.suggest.example),
    el('p', { class: 'prjas-hint', id: 'prjsv-sent' }, t.suggest.sent),
    ...(busy ? [el('p', { class: 'prjas-hint' }, t.suggest.previewing)] : []),
    el('div', { class: 'prjas-actions' }, preview, button(busy ? t.suggest.stop : t.assign.cancel, 'prjas-cancel', leaveView, false)),
  ]
}

/** One project of the preview: its name, then the other columns of the view. It opens nothing, which would lose the preview. */
function previewItem (project, columns) {
  const facts = columns.filter((key) => key !== 'title' && shows(project, key)).map((key) => el('div', { 'data-prjsv-field': key }, el('dt', null, t.fields[key]), el('dd', null, valueNode(project, key))))
  return el('li', { 'data-prjsv-project': project.id }, el('bdi', { class: 'prjsv-project' }, titleOf(project)), ...(facts.length ? [el('dl', { class: 'prjsv-facts' }, ...facts)] : []))
}

function viewDiff ({ text, preview: { view, ids } }) {
  const literal = (value) => el('bdi', { class: 'prjed-text' }, value)
  const parts = [
    partNode('request', literal(text.trim())),
    partNode('name', literal(view.name)),
    partNode('kind', t.suggest.kinds[view.kind]),
    partNode('columns', view.columns.map((key) => t.fields[key]).join(', ')),
    ...rulesOf(view),
    partNode('count', t.count(ids.length)),
  ]
  // it scrolls on its own, so that the buttons stay within reach
  const list = ids.length === 0 ? [] : [el('ol', { class: 'prjsv-projects', tabindex: '0', 'aria-label': t.suggest.projects }, ...inOrder(ids).map((p) => previewItem(p, view.columns)))]
  return [el('h2', null, t.suggest.title), el('dl', { class: 'prjas-change prjed-new' }, ...parts), ...list, el('p', { class: 'prjsv-shared' }, t.suggest.shared)]
}

// ── What managing a shared view shows ──

/** The actions on the open view, in a list to spread: empty when the person cannot manage it. */
function manageBar () {
  if (shown.management === null) return []
  const buttons = ['rename', 'duplicate', shown.management.pinned ? 'unpin' : 'pin'].map((op) => {
    const node = button(t.manage.open[op], 'prjmg-open', (event) => startManage(op, event), isHeld())
    node.dataset.prjmgOp = op
    return node
  })
  return [el('div', { class: 'prjmg-bar', role: 'group', 'aria-label': t.manage.label }, ...buttons)]
}

function manageName (asked, busy) {
  const input = el('input', { class: 'prjed-input prjmg-name', type: 'text', autocomplete: 'off', 'aria-required': 'true', 'aria-describedby': 'prjed-error-name', ...(busy ? { disabled: '' } : {}) })
  input.value = asked.name
  input.addEventListener('input', () => {
    if (asked !== change || asked.step !== 'pick') return
    asked.name = input.value
    markField('name', input)
  })
  asked.input = input
  return el('div', { class: 'prjed-field' }, el('label', { class: 'prjas-label' }, t.manage.name, input), el('small', { class: 'prjed-error', id: 'prjed-error-name', hidden: '' }))
}

function manageForm (asked) {
  const { op, current, expired } = asked
  const busy = isBusy()
  const said = asked.said ?? (expired ? t.assign.expired : null)
  return [
    el('h2', null, t.manage.titles[op]),
    ...(said === null ? [] : [el('p', { class: 'prjsv-said' }, said)]),
    el('p', { class: 'prjas-hint prjed-parent' }, `${t.suggest.pick}${t.suggest.colon}`, el('bdi', { class: 'prjed-text' }, current)),
    ...(isNamed(op) ? [manageName(asked, busy)] : []),
    el('p', { class: 'prjas-hint' }, t.manage.scope[op]),
    ...(busy ? [el('p', { class: 'prjas-hint' }, t.assign.previewing)] : []),
    el('div', { class: 'prjas-actions' }, button(t.assign.preview, 'prjas-main prjas-preview', askPreview, busy), button(t.assign.cancel, 'prjas-cancel', cancelChange, busy)),
  ]
}

/** The name and the place of the view on both sides, then the projects it shows. Their values are left out: none of them changes. */
function manageDiff ({ op, preview }) {
  const { ids } = preview
  const stateOf = ({ name, pinned }) => el('div', null, el('bdi', { class: 'prjed-text' }, name), el('small', { class: 'prjmg-state' }, pinned ? t.manage.pinned : t.manage.notPinned))
  const list = ids.length === 0 ? [] : [el('ol', { class: 'prjsv-projects', tabindex: '0', 'aria-label': t.suggest.projects }, ...inOrder(ids).map((p) => previewItem(p, [])))]
  return [
    el('h2', null, t.manage.titles[op]),
    beforeAfter({ class: 'prjas-change prjmg-diff' }, (side) => stateOf(preview[side]), op === 'duplicate' ? t.manage.sides : t.assign),
    el('dl', { class: 'prjas-change prjed-new' }, partNode('count', t.count(ids.length))),
    ...list,
    el('p', { class: 'prjsv-shared' }, `${t.manage.scope[op]} ${t.manage.kept}`),
  ]
}

// ── Who is assigned ──

/** The field must be offered by the server and present in this very record, even empty. */
function canAssign (record, field) {
  if (!data.assignments?.fields.includes(field) || !has(record, field)) return false
  return isBlank(record.values[field]) || typeof record.values[field] === 'string'
}

/** The id always follows the name: two people may have the same one. */
function personNode (person) {
  if (person === null) return el('span', { class: 'prjas-person muted' }, t.assign.nobody)
  if (isBlank(person.name)) return el('span', { class: 'prjas-person' }, person.id)
  return el('span', { class: 'prjas-person' }, el('bdi', null, person.name), el('small', null, person.id))
}

function button (label, className, action, disabled) {
  const node = el('button', { type: 'button', class: `plain prjas-button ${className}`, ...(disabled ? { disabled: '' } : {}) }, label)
  node.addEventListener('click', action)
  return node
}

/** The id tells apart two people, or two customers, of the same name. */
const optionLabel = ({ id, name }) => isBlank(name) ? id : `${name} (${id})`

function pickStep ({ current, choice: chosen, expired }) {
  const { people } = data.assignments
  const busy = isBusy()
  const option = (value, label) => {
    const node = el('option', { value }, label)
    node.selected = value === (chosen ?? '')
    return node
  }
  const options = people.map((p) => option(p.id, optionLabel(p)))
  if (current !== null && !people.some((p) => p.id === current)) {
    const unlisted = option(current, t.assign.unlisted(current))
    unlisted.disabled = true
    options.unshift(unlisted)
  }
  const select = el('select', { class: 'prjas-select', autocomplete: 'off', ...(busy ? { disabled: '' } : {}) }, option('', current === null ? t.assign.nobody : t.assign.none), ...options)
  const preview = button(t.assign.preview, 'prjas-main prjas-preview', askPreview, busy || chosen === current)
  select.addEventListener('change', () => {
    if (change?.kind !== ASSIGN || change.step !== 'pick') return
    change.choice = select.value === '' ? null : select.value
    preview.disabled = change.choice === change.current
  })
  return [
    ...(expired ? [el('p', { class: 'prjas-hint' }, t.assign.expired)] : []),
    el('label', { class: 'prjas-label' }, t.assign.choose, select),
    ...(busy ? [el('p', { class: 'prjas-hint' }, t.assign.previewing)] : []),
    el('div', { class: 'prjas-actions' }, preview, button(t.assign.cancel, 'prjas-cancel', cancelChange, busy)),
  ]
}

const beforeAfter = (attributes, node, labels = t.assign) => el('dl', { class: 'prjas-change', ...attributes }, ...['before', 'after'].map((name) => el('div', { class: `prjas-${name}` }, el('dt', null, labels[name]), el('dd', null, node(name)))))

function personDiff ({ preview }) {
  return [beforeAfter(null, (name) => personNode(preview[name]))]
}

function previewStep () {
  const { kind, step } = change
  const { words } = kind
  const busy = isBusy()
  // nothing was typed to assign a person or to pin a view
  const typed = kind === MANAGE ? isNamed(change.op) : kind !== ASSIGN
  return [
    ...kind.diff(change),
    el('p', { class: 'prjas-hint' }, busy ? words[step] : words.check),
    el('div', { class: 'prjas-actions' },
      button(words.confirm, 'prjas-main prjas-confirm', confirmChange, busy),
      ...(typed ? [button(words.amend, 'prjed-amend', amendChange, busy)] : []),
      button(words.cancel, 'prjas-cancel', cancelChange, busy)),
  ]
}

/** The change under way, at its current step. */
function panelNode (label, className = '') {
  const content = change.preview === null ? change.kind.form(change) : previewStep()
  return el('div', { class: `prjas-panel ${className}`.trim(), role: 'group', tabindex: '-1', 'data-step': change.step, 'aria-label': label, 'aria-busy': String(isBusy()) }, ...content)
}

/** The person assigned and the button to change them or, once opened, the steps of the change. */
function assignNode (record, field) {
  const slot = (...children) => el('div', { class: 'prjas-slot', 'data-prjas-id': record.id, 'data-prjas-field': field }, ...children)
  const label = t.assign.fields[field]
  if (change?.kind === ASSIGN && change.id === record.id && change.field === field) return slot(panelNode(`${label}, ${titleOf(record)}`))
  const value = record.values[field]
  const action = isBlank(value) ? t.assign.give : t.assign.change
  const opener = button(action, 'prjas-open', () => startAssign(record, field), isHeld())
  opener.setAttribute('aria-label', t.assign.openLabel(action, label, titleOf(record)))
  return slot(el('div', { class: 'prjas-line' }, personNode(isBlank(value) ? null : personOf(value)), opener))
}

// ── What a form shows ──

const editLabel = (key) => t.edit.fields[key] ?? t.fields[key]
const parentTitle = (id) => titleOf(data.projects.find((p) => p.id === id))

/** The button that opens a form, in a list to spread: empty when there is nothing the person may write. */
function editOpener (object, op, record = null) {
  if (editableKeys(object, op, record).length === 0) return []
  const action = t.edit.open[object][op]
  const opener = button(action, 'prjed-open', (event) => startEdit(object, op, record, event), isHeld())
  opener.dataset.prjedObject = object
  opener.dataset.prjedOp = op
  if (record !== null) {
    opener.dataset.prjedId = record.id
    opener.setAttribute('aria-label', t.edit.openLabel(action, titleOf(record)))
  }
  return [opener]
}

function fieldNode (asked, key, busy) {
  const { object, draft, inputs } = asked
  const kept = original(asked, key)
  const attributes = { class: 'prjed-input', 'data-prjed-key': key, autocomplete: 'off', 'aria-describedby': `prjed-error-${key}`, ...(key === 'title' ? { 'aria-required': 'true' } : {}), ...(busy ? { disabled: '' } : {}) }
  const options = OPTIONS[object][key]
  let input
  if (key === 'customer') {
    // the link received stays as long as nothing else is chosen, but it cannot be chosen again
    const unlisted = kept === null || data.customers.some((c) => c.id === kept) ? [] : [el('option', { value: kept, disabled: '' }, t.assign.unlisted(kept))]
    input = el('select', attributes, el('option', { value: '' }, t.edit.noCustomer), ...unlisted, ...data.customers.map((c) => el('option', { value: c.id }, optionLabel(c))))
  } else if (options) {
    // a value outside the usual choices stays, exactly as received
    const others = kept === null || options.includes(kept) ? [] : [el('option', { value: kept }, kept)]
    input = el('select', attributes, el('option', { value: '' }, t.edit.empty), ...others, ...options.map((value) => el('option', { value }, choice(value).label)))
  } else if (key.endsWith('_date')) input = el('input', { ...attributes, type: 'date', max: '9999-12-31' })
  else input = el('input', { ...attributes, type: 'text', ...(NUMERIC.includes(key) ? { inputmode: 'decimal' } : {}) })
  input.value = draft[key] ?? String(kept ?? '')
  input.addEventListener('input', () => {
    if (asked !== change || asked.step !== 'pick') return
    draft[key] = input.value
    markField(key, input)
    ui.main.querySelector('.prjed-unchanged').hidden = true
    showHints(asked, ui.main.querySelector('[data-rule-hints]'))
  })
  inputs[key] = input
  const label = key === 'title' ? t.edit.required(editLabel(key)) : editLabel(key)
  const wide = key === 'title' || key === 'customer'
  return el('div', { class: wide ? 'prjed-field prjed-wide' : 'prjed-field' }, el('label', { class: 'prjas-label' }, label, input), el('small', { class: 'prjed-error', id: `prjed-error-${key}`, hidden: '' }))
}

/** Leaves the zone alone when nothing changes, so that the same hints are not read out at each key. */
function showHints (asked, zone) {
  const messages = hintsOf(asked)
  if (messages.join('\n') === [...zone.children].map((line) => line.textContent).join('\n')) return
  zone.replaceChildren(...messages.map((text) => el('p', { class: 'prjhn-hint' }, text)))
}

const editHeading = ({ object, op }) => el('h2', null, t.edit.titles[object][op])

function editForm (asked) {
  const busy = isBusy()
  const fields = el('div', { class: 'prjed-fields' }, ...asked.keys.map((key) => fieldNode(asked, key, busy)))
  // under the fields: a hint that comes or goes does not move the one being typed in
  const hints = el('div', { class: 'prjhn-hints', role: 'status', 'aria-label': t.edit.hints, 'data-rule-hints': '' })
  showHints(asked, hints)
  return [
    editHeading(asked),
    ...(asked.expired ? [el('p', { class: 'prjas-hint' }, t.assign.expired)] : []),
    ...(asked.project === null ? [] : [el('p', { class: 'prjas-hint prjed-parent' }, t.edit.parent(parentTitle(asked.project)))]),
    el('div', null, fields, hints),
    el('p', { class: 'prjas-hint prjed-unchanged', hidden: '' }, t.edit.unchanged),
    ...(busy ? [el('p', { class: 'prjas-hint' }, t.assign.previewing)] : []),
    el('div', { class: 'prjas-actions' }, button(t.assign.preview, 'prjas-main prjas-preview', askPreview, busy), button(t.assign.cancel, 'prjas-cancel', cancelChange, busy)),
  ]
}

/** One side of the preview, 'before' or 'after', in full: nothing is rounded, no currency is added, and empty is said in words. */
function editValue ({ object, preview }, key, side) {
  const value = preview[side][key]
  if (isBlank(value)) return el('span', { class: 'muted' }, key === 'customer' ? t.edit.noCustomer : t.edit.empty)
  if (key === 'customer') return personNode({ id: String(value), name: preview.customerNames[side] })
  if (key === 'project') return personNode({ id: value, name: parentTitle(value) })
  if (OPTIONS[object][key]?.includes(value)) return tag(value)
  if (isNumber(value)) return numbers.format(value)
  if (key.endsWith('_date') && isDate(value)) return dateText(value)
  return el('bdi', { class: 'prjed-text' }, value)
}

function editDiff (asked) {
  const { object, op, preview } = asked
  const keys = EDITABLE[object].filter((k) => Object.hasOwn(preview.after, k))
  if (op === 'create') {
    const lines = keys.map((key) => el('div', { 'data-prjed-diff': key }, el('dt', null, editLabel(key)), el('dd', null, editValue(asked, key, 'after'))))
    return [editHeading(asked), el('dl', { class: 'prjas-change prjed-new' }, ...lines)]
  }
  const changes = keys.map((key) => el('div', { class: 'prjed-diff', 'data-prjed-diff': key }, el('b', null, editLabel(key)), beforeAfter({ 'aria-label': editLabel(key) }, (side) => editValue(asked, key, side))))
  return [editHeading(asked), ...changes]
}

function editPanel () {
  const { object, op, record } = change
  const title = t.edit.titles[object][op]
  return panelNode(record === null ? title : `${title}, ${titleOf(record)}`, 'prjed-panel')
}

// ── One project ──

function taskItem (task) {
  const attributes = { 'data-prjcal-task': task.id }
  if (isEditing('project_task', 'update', task.id)) return el('li', attributes, editPanel())
  const { values } = task
  const editable = canAssign(task, 'assignee')
  const about = []
  if (!isBlank(values.due_date)) about.push(`${t.fields.due_date} : ${dateText(values.due_date)}`)
  if (!editable && !isBlank(values.assignee)) about.push(`${t.fields.assignee} : ${plain(values.assignee)}`)
  const lines = about.map((line) => el('small', null, lang === 'fr' ? line : line.replace(' : ', ': ')))
  if (editable) lines.push(el('small', null, t.assign.fields.assignee), assignNode(task, 'assignee'))
  const what = el('div', { class: editable ? 'what prjas-grow' : 'what' }, icon('task'), el('div', editable ? { class: 'prjas-grow' } : null, linkNode('task', task.id, titleOf(task)), ...lines))
  const status = isBlank(values.status) ? [] : [tag(values.status)]
  const opener = editOpener('project_task', 'update', task)
  return el('li', attributes, what, ...(opener.length ? [el('div', { class: 'prjed-side' }, ...status, ...opener)] : status))
}

function tasksOf (project) {
  if (data.tasks === null) return [el('h2', null, t.tasks), el('p', { class: 'muted', 'data-tasks': 'unavailable' }, t.tasksHidden)]
  const heading = (text) => {
    if (isEditing('project_task', 'create', null)) return el('div', { class: 'prjed-create' }, el('h2', null, text), editPanel())
    const opener = editOpener('project_task', 'create')
    return opener.length ? el('div', { class: 'prjed-head' }, el('h2', null, text), ...opener) : el('h2', null, text)
  }
  const tasks = data.tasks.filter((r) => r.values.project === project.id)
  if (!tasks.length && !data.truncated && isEditing('project_task', 'create', null)) return [heading(t.tasks)]
  if (tasks.length === 0) return [heading(t.tasks), el('p', { class: 'muted', 'data-tasks': 'empty' }, data.truncated ? t.noTasksPartial : t.noTasks)]
  return [heading(`${t.tasks} · ${tasks.length}${data.truncated ? '+' : ''}`), el('ul', { class: 'related', 'data-tasks': 'list' }, ...tasks.map(taskItem))]
}

/** The star of the open project, in a list to spread: empty when the person has no preferences here. */
function starNode (project) {
  if (data.preferences === null) return []
  const pressed = isFavorite(project)
  // not `disabled`, which would lose the focus while it is being saved
  const node = el('button', { type: 'button', class: 'plain prjpf-star', 'aria-pressed': String(pressed), 'aria-disabled': String(saving !== null || change !== null), 'aria-label': t.edit.openLabel(t.prefs.star, titleOf(project)) }, starIcon(), t.prefs.star)
  node.addEventListener('click', (event) => {
    // the second click of a double click would undo the first
    if (event.detail > 1) return
    savePreference({ action: 'favorite', id: project.id, value: !pressed }, pressed ? t.prefs.removed : t.prefs.added)
  })
  return [node]
}

function detailView (project) {
  const { customer } = project.values
  // without a name the person may see, the id stands alone and leads nowhere
  const isNamedCustomer = (key) => key === 'customer' && !isBlank(customerName(customer))
  const labelOf = (key) => isNamedCustomer(key) ? t.edit.fields.customer : t.fields[key]
  const nodeOf = (key) => isNamedCustomer(key) ? el('span', { class: 'prjas-person' }, linkNode('customer', customer, customerName(customer)), el('small', null, customer)) : valueNode(project, key)
  const pair = (key, className, big) => el('div', { class: className, 'data-field': key }, el('dt', null, labelOf(key)), el('dd', big ? { class: 'big' } : null, nodeOf(key)))
  const facts = FACTS.filter((key) => shows(project, key)).map((key) => pair(key, 'box', key === 'budget' || key.endsWith('_date')))
  const assigned = (key) => el('div', { class: 'chunk', 'data-field': key }, el('dt', null, t.assign.fields[key]), el('dd', null, assignNode(project, key)))
  const info = INFO.filter((key) => shows(project, key)).map((key) => key === 'responsible' && canAssign(project, key) ? assigned(key) : pair(key, 'chunk', false))
  const identity = el('div', { class: 'chunk', 'data-field': 'id' }, el('dt', null, t.fields.id), el('dd', null, project.id))
  const actions = [...starNode(project), ...editOpener('project', 'update', project)]
  // the form takes the place of the values it changes
  const top = isEditing('project', 'update', project.id)
    ? [editPanel()]
    : [...(actions.length ? [el('div', { class: 'prjed-bar' }, ...actions)] : []), ...(facts.length ? [el('dl', { class: 'facts' }, ...facts)] : [])]
  const body = el('div', null, ...top, ...summarySection({ scope: 'project', projects: [project], tasks: data.tasks }), el('section', { class: 'section' }, ...tasksOf(project)), ...discussionSection('project', project), ...activitySection('project', project))
  return el('div', { class: 'detail' }, body, el('dl', { class: 'info' }, ...info, identity))
}

// ── The read-only sheets of a task and of a customer ──

const sheetField = ([key, label, value]) => el('div', { class: 'box', 'data-field': key }, el('dt', null, label), el('dd', null, value))
const sheetNode = (...children) => el('section', { class: 'prjnav-detail', 'data-prjnav-kind': sheet.kind, 'data-prjnav-id': sheet.id, 'aria-labelledby': 'title' }, ...children)

/** The fields received for this task, and only them. As in the project, the person has a name only when the list of people was received. */
function taskSheet (task, project) {
  const { assignee } = task.values
  const person = canAssign(task, 'assignee')
    ? [t.assign.fields.assignee, personNode(isBlank(assignee) ? null : personOf(assignee))]
    : [t.fields.assignee, valueNode(task, 'assignee')]
  const fields = [
    ['title', t.nav.kinds.task, titleOf(task)],
    ['status', t.fields.status, valueNode(task, 'status')],
    ['due_date', t.fields.due_date, valueNode(task, 'due_date')],
    ['assignee', ...person],
    ['project', t.nav.kinds.project, titleOf(project)],
  ]
  return sheetNode(el('dl', { class: 'facts' }, ...fields.filter(([key]) => has(task, key)).map(sheetField)), ...summarySection({ scope: 'task', projects: [project], tasks: data.tasks, taskId: task.id }), ...discussionSection('project_task', task), ...activitySection('project_task', task))
}

/** The projects received that hold this very id: another customer of the same name has its own sheet. */
function customerSheet (id) {
  const projects = data.projects.filter((p) => p.values.customer === id)
  const items = projects.map((p) => el('li', null, el('div', { class: 'what' }, icon('folder'), el('div', null, linkNode('project', p.id, titleOf(p)))), ...(isBlank(p.values.status) ? [] : [tag(p.values.status)])))
  return sheetNode(
    el('dl', { class: 'facts' }, sheetField(['customer', t.nav.kinds.customer, personNode({ id, name: customerName(id) })])),
    el('section', { class: 'section' },
      el('h2', null, `${t.nav.projects} · ${projects.length}${data.truncated ? '+' : ''}`),
      ...(data.truncated ? [el('p', { class: 'muted', 'data-prjnav-partial': '' }, t.nav.partial)] : []),
      el('ul', { class: 'related', role: 'list' }, ...items)))
}

const sheetView = (project) => sheet.kind === 'task' ? taskSheet(taskOf(sheet.id), project) : customerSheet(sheet.id)

// ── The factual summary, worked out from what was received ──

/** The summary of what is shown, or null when it does not hold together. */
function summaryOf (asked, columns) {
  try {
    // Narrow before computing: a hidden column must not contribute even indirectly.
    const projects = columns === null ? asked.projects : asked.projects.map(project => pick(project, columns))
    const result = summarizeProjects({ ...asked, projects, truncated: data.truncated })
    return isPlain(result) && result.scope === asked.scope ? result : null
  } catch {
    return null
  }
}

/** The facts present in the summary, and only them. */
function summaryFacts (result) {
  const words = t.summary.facts
  const name = (value) => el('bdi', null, plain(value))
  const health = (value) => `${t.fields.health}${t.suggest.colon}${choice(value).label}`
  const facts = [
    ['title', t.fields.title, name],
    ['parentTitle', t.nav.kinds.project, name],
    ['count', t.title, plain],
    ['status', t.fields.status, tag],
    ['health', t.fields.health, tag],
    ['risk', health('at_risk'), plain],
    ['blocked', health('blocked'), plain],
    ['progress', words.progress, bar],
    ['budget', result.scope === 'list' ? words.budget : t.fields.budget, () => amount(result)],
    ['end_date', words.end_date, dateText],
    ['due_date', t.fields.due_date, dateText],
    ['taskCount', t.tasks, plain],
    ['done', words.done, plain],
    ['nextDue', words.nextDue, dateText],
    ['undated', words.undated, plain],
  ]
  const isShown = (key) => Object.hasOwn(result, key) && !isBlank(result[key])
  return facts.filter(([key]) => isShown(key)).map(([key, label, node]) => el('div', { 'data-prjsum-field': key }, el('dt', null, label), el('dd', null, node(result[key]))))
}

function summaryNodes (asked, columns) {
  const result = summaryOf(asked, columns)
  if (result === null) return [el('p', { class: 'muted prjsum-none' }, t.summary.none)]
  const { scope } = asked
  const covers = [t.summary.scopes[columns === null ? scope : 'view'], ...(scope === 'task' ? [] : [Object.hasOwn(result, 'taskCount') ? t.summary.withTasks : t.summary.withoutTasks])]
  return [
    el('p', { class: 'muted prjsum-local' }, t.summary.local),
    el('p', { class: 'muted prjsum-scope' }, covers.join(' ')),
    ...(result.partial ? [el('p', { class: 'prjsum-partial' }, t.summary.partial)] : []),
    el('dl', { class: 'prjsum-facts' }, ...summaryFacts(result)),
  ]
}

/** The folded summary of `{ scope, projects, tasks, taskId }`, in a list to spread: empty while something is being changed. It unfolds in place, so the focus, the history and the discussion stay as they are. */
function summarySection (asked, columns = null) {
  if (change !== null) return []
  const panel = el('div', { class: 'prjsum-panel', id: 'prjsum-panel', hidden: '' })
  const toggle = el('button', { type: 'button', class: 'plain prjsum-toggle', 'aria-expanded': 'false', 'aria-controls': 'prjsum-panel' }, t.summary.title)
  toggle.addEventListener('click', (event) => {
    // the second click of a double click would undo the first
    if (event.detail > 1) return
    const opening = panel.hidden
    panel.replaceChildren(...(opening ? summaryNodes(asked, columns) : []))
    panel.hidden = !opening
    toggle.setAttribute('aria-expanded', String(opening))
  })
  return [el('section', { class: asked.scope === 'list' ? 'prjsum prjsum-top' : 'section prjsum', 'aria-label': t.summary.title, 'data-prjsum-scope': asked.scope }, toggle, panel)]
}

// ── The history of a project or of a task ──

/** Folds the history and gives up its request: an answer that still comes is ignored. */
function leaveActivity () {
  unfolded?.controller.abort()
  unfolded = null
}

/** A moment exactly as toISOString writes it: UTC, with its milliseconds. */
function isMoment (value) {
  if (typeof value !== 'string') return false
  const date = new Date(value)
  return !Number.isNaN(date.getTime()) && date.toISOString() === value
}

/** The history, `{ events, more }`, or null when it is not exactly the one of this record, or names a field that was not received with it. */
function acceptActivity ({ object, id, events, more }, asked) {
  if (object !== asked.object || id !== asked.record.id || typeof more !== 'boolean' || !Array.isArray(events) || events.length > MAX_EVENTS) return null
  const isField = (key) => typeof key === 'string' && has(asked.record, key)
  // only an update names fields, and it always does
  const isEvent = (event) => isPlain(event) && EVENT_KINDS.includes(event.kind) && isMoment(event.at) && Array.isArray(event.fields) &&
    (event.fields.length > 0) === (event.kind === 'update') && event.fields.every(isField) && new Set(event.fields).size === event.fields.length
  return events.every(isEvent) ? { events: events.map(({ kind, at, fields }) => ({ kind, at, fields })), more } : null
}

/** One reading of a history: `{ events, more }` or `{ error }`. */
async function readActivity (asked) {
  const timer = setTimeout(() => asked.controller.abort(), TIMEOUT_MS)
  try {
    const response = await send(ACTIVITY_ENDPOINT, { action: 'read', object: asked.object, id: asked.record.id }, { signal: asked.controller.signal })
    let body = null
    try { body = await response.json() } catch { /* no JSON: the status decides */ }
    if (!response.ok || body?.ok !== true) return { error: errorOf(response, body) || 'failed' }
    return acceptActivity(body, asked) ?? { error: 'failed' }
  } catch {
    return { error: 'failed' }
  } finally {
    clearTimeout(timer)
  }
}

const activityLabel = (key) => t.assign.fields[key] ?? t.nav.kinds[key] ?? t.fields[key]

function eventNode ({ kind, at, fields }) {
  const names = fields.length === 0 ? [] : [el('small', { class: 'prjact-fields' }, `${t.activity.fields}${t.suggest.colon}${fields.map(activityLabel).join(', ')}`)]
  return el('li', { class: 'prjact-event', 'data-prjact-kind': kind }, el('b', { class: 'prjact-kind' }, t.activity.kinds[kind]), el('time', { class: 'prjact-time', datetime: at }, moments.format(new Date(at))), ...names)
}

/** The events in the order received, the latest first. */
function activityNodes ({ events, more }) {
  return [
    events.length === 0 ? el('p', { class: 'muted prjact-empty' }, t.activity.none) : el('ul', { class: 'prjact-list', role: 'list', 'aria-label': t.activity.title }, ...events.map(eventNode)),
    ...(more ? [el('p', { class: 'muted prjact-more' }, t.activity.more)] : []),
  ]
}

/** Folds or unfolds the history in place: the page is not drawn again, so the focus stays on the button. */
async function toggleActivity (object, record, toggle, panel) {
  const show = (said, ...children) => {
    toggle.setAttribute('aria-expanded', String(unfolded !== null))
    panel.hidden = unfolded === null
    panel.replaceChildren(...children)
    ui.live.textContent = said
  }
  if (unfolded !== null) {
    leaveActivity()
    return show('')
  }
  if (isLinkHeld()) {
    ui.live.textContent = t.activity.held
    return
  }
  const asked = { object, record, controller: new AbortController() }
  unfolded = asked
  show(t.activity.loading, el('p', { class: 'muted prjact-loading' }, t.activity.loading))
  const answer = await readActivity(asked)
  if (asked !== unfolded) return
  // the access was withdrawn since the projects were read
  if (answer.error === 'forbidden') return reread(['red', t.activity.forbidden], shown?.id ?? null)
  if (answer.error) return show(t.activity.failed, el('p', { class: 'prjact-error' }, t.activity.failed))
  const said = [answer.events.length === 0 ? t.activity.none : t.activity.count(answer.events.length), ...(answer.more ? [t.activity.more] : [])]
  show(said.join(' '), ...activityNodes(answer))
}

/** The folded history of a record, in a list to spread: empty when the server offers none. */
function activitySection (object, record) {
  if (!data.activity) return []
  const panel = el('div', { class: 'prjact-panel', id: 'prjact-panel', hidden: '' })
  const toggle = el('button', { type: 'button', class: 'plain prjact-toggle', 'aria-expanded': 'false', 'aria-controls': 'prjact-panel', 'aria-disabled': String(isLinkHeld()) }, t.activity.title)
  toggle.addEventListener('click', (event) => {
    // the second click of a double click would undo the first
    if (event.detail > 1) return
    toggleActivity(object, record, toggle, panel)
  })
  return [el('section', { class: 'section prjact', 'aria-label': t.activity.title, 'data-prjact-object': object, 'data-prjact-id': record.id }, toggle, panel)]
}

// ── The private discussion of a project or of a task ──

/** Closes the discussion and forgets it, message being written included. An answer that still comes is ignored. */
function leaveDiscussion () {
  talk?.controller?.abort()
  talk = null
}

/** Whether going on would lose the message being written. The person is then brought back to it. */
function keepsDraft () {
  if (!isWriting()) return false
  ui.live.textContent = t.chat.held
  talk.nodes.input.focus()
  return true
}

/** The discussion, `{ audience, participants, post, messages, more }`, or null when it is not exactly the one of this record: who can read it must never be shown in part. */
function acceptDiscussion ({ object, id, audience, participants, post, messages, more }, asked) {
  if (object !== asked.object || id !== asked.record.id || typeof audience !== 'string' || !/^[0-9a-f]{64}$/.test(audience)) return null
  if (typeof post !== 'boolean' || typeof more !== 'boolean') return null
  const isName = (name) => typeof name === 'string' && !isBlank(name) && name.length <= MAX_PARTICIPANT_NAME
  if (!Array.isArray(participants) || participants.length === 0 || participants.length > MAX_PARTICIPANTS) return null
  if (!participants.every(isName) || new Set(participants).size !== participants.length) return null
  const isMessage = (m) => isPlain(m) && participants.includes(m.author) && isMoment(m.at) && typeof m.text === 'string' && m.text !== '' && m.text.length <= MAX_MESSAGE
  if (!Array.isArray(messages) || messages.length > MAX_MESSAGES || !messages.every(isMessage)) return null
  return { audience, participants: [...participants], post, messages: messages.map(({ author, at, text }) => ({ author, at, text })), more }
}

/** One request of the discussion: `{ thread }`, or `{ refused, error }` where `refused` means that nothing was posted. */
async function askDiscussion (asked, request) {
  const current = new AbortController()
  asked.controller = current
  const timer = setTimeout(() => current.abort(), TIMEOUT_MS)
  try {
    const response = await send(DISCUSSION_ENDPOINT, request, { signal: current.signal })
    let body = null
    try { body = await response.json() } catch { /* no JSON: the status decides */ }
    const thread = response.ok && body?.ok === true ? acceptDiscussion(body, asked) : null
    if (thread !== null && (request.action === 'read' || request.audience === thread.audience)) return { thread }
    // after a failure of the server itself, nobody knows what was saved
    return { refused: response.status < 500 && (body?.ok === false || !response.ok), error: errorOf(response, body) }
  } catch {
    return { refused: false, error: '' }
  } finally {
    clearTimeout(timer)
  }
}

/** Without randomUUID, which a page served over plain HTTP does not have, a message could be posted twice. */
const canPost = (thread) => thread !== null && thread.post && typeof crypto.randomUUID === 'function'

/** Says what can be done now, in the discussion and around it, without drawing anything again: the focus and the text stay. */
function markDiscussion () {
  const { thread, busy, panel, nodes: { state, input, post, cancel, reload } } = talk
  const writing = isWriting()
  const waiting = busy !== null
  panel.setAttribute('aria-busy', String(waiting))
  state.textContent = busy ?? (talk.locked ? t.chat.locked : writing ? t.chat.held : '')
  state.hidden = state.textContent === ''
  input.readOnly = waiting || talk.locked || !canPost(thread)
  // not `disabled`, which would lose the focus
  post.setAttribute('aria-disabled', String(input.readOnly || !writing))
  cancel.setAttribute('aria-disabled', String(waiting || !writing))
  reload.setAttribute('aria-disabled', String(waiting))
  reload.hidden = waiting && thread === null
  for (const node of [ui.back, ui.refresh, ...ui.content.querySelectorAll('.prjnav-link, .prjpf-star')]) node.setAttribute('aria-disabled', String(writing))
  for (const node of ui.content.querySelectorAll('.prjas-open, .prjed-open')) node.disabled = isHeld()
}

const messageNode = ({ author, at, text }) => el('li', { class: 'prjchat-message' },
  el('div', { class: 'prjchat-by' }, el('bdi', { class: 'prjchat-author' }, author), el('time', { class: 'prjchat-time', datetime: at }, moments.format(new Date(at)))),
  el('p', { class: 'prjchat-text', dir: 'auto' }, text))

/** Draws what was received, the latest message in sight. A message being written stays, even when it can no longer be posted. */
function drawDiscussion () {
  const { thread, changed, panel, nodes: { error, state, label, post, cancel, reload } } = talk
  if (thread === null) return panel.replaceChildren(state, error, reload)
  const { participants, messages, more } = thread
  const people = participants.flatMap((name, i) => [...(i === 0 ? [] : [', ']), el('bdi', null, name)])
  const list = messages.length === 0
    ? el('p', { class: 'muted prjchat-empty' }, t.chat.none)
    : el('ul', { class: 'prjchat-list', role: 'list', tabindex: '0', 'aria-label': t.chat.title }, ...messages.map(messageNode))
  panel.replaceChildren(
    el('div', { class: 'prjchat-head' }, el('p', { class: 'prjchat-audience' }, el('b', null, `${t.chat.audience(participants.length)}${t.suggest.colon}`), ...people), reload),
    el('p', { class: 'prjchat-warning', id: 'prjchat-warning' }, t.chat.warning),
    ...(changed ? [el('p', { class: 'prjchat-changed' }, t.chat.changed)] : []),
    ...(more ? [el('p', { class: 'muted prjchat-more' }, t.chat.more)] : []),
    list,
    error,
    ...(canPost(thread) ? [] : [el('p', { class: 'muted prjchat-readonly' }, t.chat.readOnly)]),
    ...(canPost(thread) || isWriting() ? [label, el('div', { class: 'prjchat-actions' }, post, cancel)] : []),
    state)
  // only possible once it is in the page
  list.scrollTop = list.scrollHeight
}

function sayError (text) {
  const { error } = talk.nodes
  error.textContent = text ?? ''
  error.hidden = text === null
  if (text !== null) ui.live.textContent = text
}

/** Sends one request and shows that it is under way. The answer, or null when it comes too late to matter or when the page is read again because the access was withdrawn. */
async function waitDiscussion (asked, busy, request) {
  asked.busy = busy
  sayError(null)
  markDiscussion()
  ui.live.textContent = busy
  const answer = await askDiscussion(asked, request)
  if (asked !== talk) return null
  asked.busy = null
  if (answer.error !== 'forbidden') return answer
  reread(['red', t.chat.forbidden], shown?.id ?? null)
  return null
}

/** Shows what was received. The focus only moves when drawing has just taken it away. */
function showThread (asked, thread, said, target) {
  asked.changed = asked.thread !== null && asked.thread.audience !== thread.audience
  if (asked.changed && isWriting()) asked.locked = true
  asked.thread = thread
  drawDiscussion()
  markDiscussion()
  ui.live.textContent = [said, ...(asked.changed ? [t.chat.changed] : [])].join(' ')
  if (document.activeElement === document.body) target.focus({ preventScroll: true })
}

async function readDiscussion (asked) {
  if (asked !== talk || asked.busy !== null) return
  const answer = await waitDiscussion(asked, t.chat.loading, { action: 'read', object: asked.object, id: asked.record.id })
  if (answer === null) return
  if (answer.thread) return showThread(asked, answer.thread, answer.thread.messages.length === 0 ? t.chat.none : t.chat.count(answer.thread.messages.length), asked.nodes.reload)
  // what was read before stays, and so does the message being written
  markDiscussion()
  sayError(t.chat.failed)
}

/** Posts the message, only ever on a click. The same text keeps its nonce until it is known to be posted, so that trying again cannot double it. */
async function postMessage (asked, event) {
  // the second click of a double click must not try again what the first one was just refused
  if (asked !== talk || asked.busy !== null || asked.locked || event.detail > 1 || !isWriting() || !canPost(asked.thread)) return
  const { input } = asked.nodes
  const text = asked.draft.trim()
  if (text.length > MAX_MESSAGE) {
    sayError(t.chat.tooLong)
    input.focus()
    return
  }
  if (!asked.nonces.has(text)) asked.nonces.set(text, crypto.randomUUID())
  const answer = await waitDiscussion(asked, t.chat.posting, { action: 'post', object: asked.object, id: asked.record.id, audience: asked.thread.audience, text, nonce: asked.nonces.get(text) })
  if (answer === null) return
  if (!answer.thread) {
    markDiscussion()
    sayError(answer.refused ? t.chat.refused : t.chat.unknown)
    return
  }
  // the same words written again later are another message
  asked.nonces.delete(text)
  asked.draft = input.value = ''
  showThread(asked, answer.thread, t.chat.posted, canPost(answer.thread) ? input : asked.toggle)
}

function discardMessage (asked) {
  if (asked !== talk || asked.busy !== null || !isWriting()) return
  asked.locked = false
  const { input } = asked.nodes
  asked.draft = input.value = ''
  // one that can no longer be posted has nothing left to be written in
  if (!canPost(asked.thread)) drawDiscussion()
  sayError(null)
  markDiscussion()
  ui.live.textContent = t.chat.discarded
  ;(canPost(asked.thread) ? input : asked.toggle).focus()
}

/** The parts that stay the same nodes as long as the discussion is open. */
function discussionNodes (asked) {
  const input = el('textarea', { class: 'prjchat-input', rows: '3', autocomplete: 'off', 'aria-describedby': 'prjchat-warning prjchat-state' })
  input.addEventListener('input', () => {
    if (asked !== talk || asked.busy !== null) return
    asked.draft = input.value
    markDiscussion()
  })
  return {
    input,
    label: el('label', { class: 'prjas-label' }, t.chat.input, input),
    error: el('p', { class: 'prjchat-error', hidden: '' }),
    state: el('p', { class: 'muted prjchat-state', id: 'prjchat-state' }),
    post: button(t.chat.post, 'prjas-main prjchat-post', (event) => postMessage(asked, event), false),
    cancel: button(t.chat.cancel, 'prjchat-cancel', () => discardMessage(asked), false),
    reload: button(t.chat.reload, 'prjchat-reload', () => readDiscussion(asked), false),
  }
}

/** Opens or closes the discussion in place: the page is not drawn again, so the history stays as it is. */
function toggleDiscussion (object, record, toggle, panel) {
  if (keepsDraft()) return
  if (talk === null && isLinkHeld()) {
    ui.live.textContent = t.chat.busy
    return
  }
  const opening = talk === null
  leaveDiscussion()
  toggle.setAttribute('aria-expanded', String(opening))
  panel.hidden = !opening
  panel.replaceChildren()
  ui.live.textContent = ''
  if (!opening) return
  const asked = { object, record, toggle, panel, nodes: null, thread: null, changed: false, locked: false, busy: null, draft: '', nonces: new Map(), controller: null }
  asked.nodes = discussionNodes(asked)
  talk = asked
  drawDiscussion()
  readDiscussion(asked)
}

/** The closed discussion of a record, in a list to spread: empty when the server offers none. */
function discussionSection (object, record) {
  if (!data.discussion) return []
  const panel = el('div', { class: 'prjchat-panel', id: 'prjchat-panel', hidden: '' })
  const toggle = el('button', { type: 'button', class: 'plain prjchat-toggle', 'aria-expanded': 'false', 'aria-controls': 'prjchat-panel', 'aria-disabled': String(isLinkHeld()) }, t.chat.title)
  toggle.addEventListener('click', (event) => {
    // the second click of a double click would undo the first
    if (event.detail > 1) return
    toggleDiscussion(object, record, toggle, panel)
  })
  return [el('section', { class: 'section prjchat', 'aria-label': t.chat.title, 'data-prjchat-object': object, 'data-prjchat-id': record.id }, toggle, panel)]
}

// ── Render ──

function render () {
  // whatever draws the page again (a link, a reading, a change, a refusal, leaving) also folds the history and closes the discussion
  leaveActivity()
  leaveDiscussion()
  const ready = phase === 'ready'
  const project = ready && selected !== null ? data.projects.find((p) => p.id === selected) : undefined
  // the form of a new project takes the place of the list
  const creating = ready && isEditing('project', 'create', null)
  // and so do the request for a view and the change of a shared one
  const asking = ready && change?.kind === VIEW
  const managing = ready && change?.kind === MANAGE
  const listed = ready && !project && !creating && !asking && !managing
  // an open view has neither search nor filters: they would no longer show what was saved
  const all = listed && shown === null
  const opener = all ? editOpener('project', 'create') : []
  document.body.dataset.phase = phase
  document.body.dataset.view = project ? 'detail' : 'list'
  ui.main.setAttribute('aria-busy', String(phase === 'loading'))
  ui.refresh.setAttribute('aria-disabled', String(phase === 'loading' || isSaving()))
  ui.back.setAttribute('aria-disabled', String(isLinkHeld()))
  ui.back.hidden = !project
  const previous = project ? trail.at(-1) : undefined
  ui['back-label'].textContent = previous ? t.nav.kinds[kindOf(previous)] : t.back
  ui.back.setAttribute('aria-label', previous ? t.nav.back[kindOf(previous)](nameOf(previous)) : t.backLabel)
  ui.title.textContent = project ? nameOf({ selected, sheet }) : t.title
  ui.count.hidden = !listed
  ui.count.textContent = ''
  ui.search.parentElement.hidden = !all || data.projects.length === 0
  for (const node of ui.tools.querySelectorAll('.prjed-open, .prjvw-bar, .prjsv-bar, .prjpf-bar')) node.remove()
  ui.tools.append(...opener)
  if (all && data.projects.length > 0) {
    ui.tools.append(viewBar())
    markBar()
  }
  if (listed && data.views !== null) ui.tools.append(savedBar())
  if (listed && data.preferences !== null && data.projects.length > 0) ui.tools.append(startBar())
  ui.tools.hidden = !listed || (data.projects.length === 0 && opener.length === 0 && data.views === null)
  ui.live.textContent = ''
  ui.notices.replaceChildren(...(flash && phase !== 'loading' && phase !== 'idle' ? [notice(...flash)] : []), ...(ready && data.published ? [notice('blue', t.mirror)] : []), ...(ready && data.truncated ? [notice('gold', t.truncated)] : []))

  if (phase === 'idle') return ui.content.replaceChildren()
  if (phase === 'loading') {
    ui.live.textContent = t.loading
    return ui.content.replaceChildren(el('p', { class: 'empty muted' }, t.loading))
  }
  if (!ready) {
    ui.live.textContent = t.errors[phase].join('. ')
    return ui.content.replaceChildren(message(t.errors[phase]))
  }
  ui.content.replaceChildren(creating ? editPanel() : asking ? panelNode(t.suggest.title, 'prjed-panel') : managing ? panelNode(`${t.manage.titles[change.op]}, ${change.current}`, 'prjed-panel prjmg-panel') : project ? (sheet === null ? detailView(project) : sheetView(project)) : shown ? savedView() : listView())
}

// ── Start ──

document.documentElement.lang = lang
// the name of a project never goes to the tab title, which the browser keeps in its history
document.title = t.title
ui['refresh-label'].textContent = t.refresh
ui.refresh.setAttribute('aria-label', t.refresh)
ui.refresh.title = t.refresh
ui.search.placeholder = t.search
ui.search.setAttribute('aria-label', t.searchLabel)

ui.back.addEventListener('click', close)
// Holding the key down goes up one level only. Leave Escape to the input during a change or while a message is written.
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || event.isComposing || ui.back.hidden || isLinkHeld() || isWriting()) return
  close()
})
ui.refresh.addEventListener('click', () => { if (phase !== 'loading' && !isSaving() && !keepsDraft()) load(null, shown?.id ?? null) })
ui.search.addEventListener('input', () => {
  query = ui.search.value
  relist()
})

// the browser may keep a page it leaves whole in memory: it is emptied first, and asks again if it comes back
window.addEventListener('pagehide', () => {
  forget()
  started = false
  flash = null
  phase = 'idle'
  render()
})
window.addEventListener('pageshow', (event) => { if (event.persisted) load() })

load()
