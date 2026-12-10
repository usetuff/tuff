import type * as en from '../new.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const NEW: Words<typeof en.NEW> = {
  projectName: 'Nom du projet',
  waitingForUpload: 'En attente de la fin de l’import…',
  toCreate: '⌘↵ pour créer',
  theNewTask: 'la nouvelle tâche',
  taskTitle: 'Titre de la tâche',
  noList: 'Sans liste',
  noOne: 'Personne',
  labels: (n: number) => (one(n) ? `${n} étiquette` : `${n} étiquettes`),
  dueOfNewTask: 'Échéance de la nouvelle tâche',
  startOfNewTask: 'Date de début de la nouvelle tâche',
  postTitle: 'Titre de l’annonce',
  writePost: 'Rédigez votre annonce…',
  post: 'Publier',
  saveDraft: 'Enregistrer le brouillon',
  toPost: '⌘↵ pour publier',
  createMore: 'Créer d’autres',
  taskCreated: 'Tâche créée',
  openIt: 'Ouvrir',
  startFrom: 'Partir d’un modèle',
  noTemplates: 'Aucun modèle pour l’instant',
  noTemplatesHint: 'Enregistrez une tâche comme modèle depuis son menu ⋯.',
  templateOptions: (name: string) => `Options de ${name}`,
  templateName: 'Nom du modèle',
  rename: 'Renommer',
  deleteTemplate: 'Supprimer le modèle',
  addsSubtasks: (n: number) => (one(n) ? `Ajoute ${n} sous-tâche` : `Ajoute ${n} sous-tâches`),
}
