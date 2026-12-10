import type * as en from '../runWindow.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const RUN_WINDOW: Words<typeof en.RUN_WINDOW> = {
  open: (name: string) => `Ouvrir l’exécution de ${name}`,
  title: (name: string) => `Exécution de ${name}`,
  close: 'Fermer',
  passedBy: (name: string) => `Déplacée dans sa liste par ${name}`,
  unblockedBy: (name: string) => `Débloquée par ${name}`,
  messageFrom: (name: string) => `Message de ${name}`,
  startedAt: (when: string) => `Commencée ${when}`,
  took: (time: string) => `Durée ${time}`,
  going: (time: string) => `En cours depuis ${time}`,
  on: (machine: string) => `sur ${machine}`,
  files: (n: number) => (one(n) ? `${n} fichier modifié` : `${n} fichiers modifiés`),
  commands: (n: number) => (one(n) ? `${n} commande` : `${n} commandes`),
  showFiles: 'Afficher les fichiers modifiés',
  showCommands: 'Afficher les commandes lancées',
  model: 'Modèle',
  tools: 'Outils',
  show: 'Afficher',
  all: 'Tout',
  messages: 'Messages',
  toolsFilter: 'Outils',
  filesFilter: 'Fichiers',
  commandsFilter: 'Commandes',
  errors: 'Erreurs',
  find: 'Rechercher dans cette exécution',
  someOf: (n: number, of: number) => `${n} étapes sur ${of}`,
  noMatch: 'Aucune étape ne correspond.',
  showAll: (n: number) => `Afficher les ${n} lignes`,
  showLess: 'Afficher moins',
}
