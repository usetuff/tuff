import type * as en from '../importFrom.js'
import type { Words } from '../../data/words.js'
import { LOCALE, one } from './grammar.js'

/* "a, b and c" — "a, b et c". */
const andList = (parts: string[], and: string) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${and} ${parts.at(-1)}`

/* A count as the reader writes numbers: 1,204 here, 1 204 in French. */
const count = (n: number) => n.toLocaleString(LOCALE)

export const IMPORT_FROM: Words<typeof en.IMPORT_FROM> = {
  head: 'Importer',
  linearHint: 'Chaque équipe devient un projet, avec ses tickets, leurs numéros, statuts, étiquettes, sprints et commentaires.',
  jiraHint: 'Chaque projet arrive avec ses tickets et leurs numéros, statuts, epics, sous-tâches, sprints, commentaires et pièces jointes.',
  asanaHint: 'Chaque projet arrive avec ses sections, tâches, sous-tâches, tags, commentaires et pièces jointes.',
  linearKey: 'Clé d’API Linear',
  linearWhere: 'Créez-en une dans Linear → Settings → Security & access. Elle ne sert qu’à cette importation et est supprimée à la fin.',
  jiraKey: 'Site Jira, e-mail et jeton d’API',
  jiraWhere: 'Créez un jeton sur id.atlassian.com → Security → API tokens. Il ne sert qu’à cette importation et est supprimé à la fin.',
  jiraSite: 'Site Jira',
  jiraEmail: 'E-mail',
  jiraToken: 'Jeton d’API',
  asanaKey: 'Jeton d’accès personnel Asana',
  asanaWhere: 'Créez-en un dans Asana → My settings → Apps → Developer apps. Il ne sert qu’à cette importation et est supprimé à la fin.',
  makeKey: 'Créer une clé',
  makeToken: 'Créer un jeton',
  howToKey: 'Comment créer une clé',
  findTeams: 'Trouver les équipes',
  findProjects: 'Trouver les projets',
  issues: (n: number) => `${n} ${n === 1 ? 'ticket' : 'tickets'}`,
  tasks: (n: number) => `${n} ${n === 1 ? 'tâche' : 'tâches'}`,
  start: 'Importer',
  running: 'Importation…',
  brought: (n: number) => `${n} importés`,
  done: 'Terminé',
  failed: 'Arrêté',
  stop: 'Arrêter l’importation',
  source: 'Importer depuis',
  attachments: 'Importer les pièces jointes',
  attachmentsHint: 'Plus rapide sans. Les fichiers sont seulement nommés.',
  goOn: 'Reprendre',
  goOnHint: 'Saisissez à nouveau la clé pour reprendre là où elle s’est arrêtée.',
  paused: 'En pause — choisissez le même fichier pour reprendre.',
  whosWho: 'Qui est qui',
  whosWhoHint: 'Choisissez qui est chaque personne ici. Ses tâches lui sont attribuées. Personne n’est ajouté à l’espace de travail.',
  nobody: 'Personne — garder le nom',
  whoIs: (name: string) => `Qui est ${name} ici`,
  broughtAll: (parts: string[]) => `${andList(parts, 'et')} importés.`,
  nTasks: (n: number) => `${count(n)} ${one(n) ? 'tâche' : 'tâches'}`,
  nComments: (n: number) => `${count(n)} ${one(n) ? 'commentaire' : 'commentaires'}`,
  nFiles: (n: number) => `${count(n)} ${one(n) ? 'fichier' : 'fichiers'}`,
  nDocuments: (n: number) => `${count(n)} ${one(n) ? 'document' : 'documents'}`,
  nFolders: (n: number) => `${count(n)} ${one(n) ? 'dossier' : 'dossiers'}`,
  leftBehind: 'Non importé :',
  filesBig: (n: number) => `${count(n)} ${one(n) ? 'fichier' : 'fichiers'} de plus de 10 Mo`,
  filesWithheld: (n: number, from: string) => `${count(n)} ${one(n) ? 'fichier' : 'fichiers'} que ${from} n’a pas fournis`,
  filesNamed: (n: number) => `${count(n)} ${one(n) ? 'fichier nommé' : 'fichiers nommés'}, non importés`,
  commentsCapped: (n: number) => `${count(n)} ${one(n) ? 'commentaire' : 'commentaires'} au-delà de ce qu’une tâche contient`,
  commentsOlder: (from: string) => `les commentaires plus anciens, absents de l’export de ${from}`,
  flattened: (n: number) => `${count(n)} ${one(n) ? 'page' : 'pages'} à plus de quatre dossiers de profondeur, dans le quatrième`,
  named: (n: number) => `${count(n)} ${one(n) ? 'tâche' : 'tâches'} où des personnes restent des noms`,
  numbersTaken: (numbers: string) => `les tâches dont le numéro était déjà pris ici (${numbers})`,
  partsLeft: (n: number) =>
    `${count(n)} ${one(n) ? 'sous-tâche dont la tâche n’est pas venue' : 'sous-tâches dont la tâche n’est pas venue'}`,
  itemsPartial: (n: number, from: string) =>
    `${count(n)} ${one(n) ? 'tâche' : 'tâches'} dont ${from} n’a pas fourni les commentaires ou les fichiers`,
  someoneElses: 'Lancée par quelqu’un d’autre',
  goOnFile: 'Choisissez le même fichier pour reprendre.',
  several: (from: string) => `Plusieurs personnes peuvent être sur une même tâche, comme dans ${from}.`,
}
