import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'Cette exportation ne contient aucun canal.',
  notAnExport:
    'Impossible de lire ce fichier comme une exportation Slack. Utilisez le .zip obtenu depuis Importer/Exporter des données dans Slack.',
  stopped: 'L’importation s’est arrêtée en cours de route. Les messages arrivés sont conservés, mais le reste ne peut pas être ajouté ici.',
  attachedInSlack: (name: string) => `Joint dans Slack : ${name}`,
  importFromSlack: 'Importer depuis Slack',
  howTo: 'Comment exporter depuis Slack',
  progress: (done: number, of: number, what: 'files' | 'messages') =>
    `${done} sur ${of} ${what === 'files' ? (one(of) ? 'fichier' : 'fichiers') : one(of) ? 'message' : 'messages'}`,
  brings: 'Importe les fils de discussion, les noms, les heures et les fichiers.',
  import: 'Importer',
  days: (n: number) => (one(n) ? `${n} jour` : `${n} jours`),
  gotIt: 'Compris',
  freePlan:
    'Une exportation standard ne comprend que les canaux publics. Les canaux privés et les messages directs nécessitent un forfait Slack payant et l’accord de Slack pour exporter toutes les conversations. Avec le forfait gratuit de Slack, l’exportation couvre les 90 derniers jours de messages et de fichiers.',
  step1: 'Ouvrez les paramètres de l’espace de travail',
  step1Said:
    'Dans Slack sur un ordinateur, cliquez sur Admin dans la barre latérale, puis sur Paramètres de l’espace de travail. Seuls les propriétaires et les administrateurs de l’espace de travail Slack peuvent le faire.',
  home: 'Accueil',
  dms: 'Messages',
  admin: 'Admin',
  manageMembers: 'Gérer les membres',
  workspaceSettings: 'Paramètres de l’espace de travail',
  billing: 'Facturation',
  step2: 'Sécurité → Importer/Exporter des données',
  step2Said:
    'Les paramètres de l’espace de travail s’ouvrent dans votre navigateur. Ouvrez l’onglet Sécurité et cliquez sur Importer/Exporter des données.',
  settings: 'Paramètres',
  security: 'Sécurité',
  permissions: 'Autorisations',
  authentication: 'Authentification',
  importExport: 'Importer/Exporter des données',
  step3: 'Choisissez les dates et cliquez sur Démarrer l’exportation',
  step3Said:
    'Dans l’onglet Exporter, choisissez une plage de dates ou gardez Tout l’historique, puis cliquez sur Démarrer l’exportation. Slack crée le fichier en arrière-plan.',
  export: 'Exporter',
  dateRange: 'Plage de dates d’exportation : Tout l’historique ▾',
  startExport: 'Démarrer l’exportation',
  step4: 'Téléchargez le .zip',
  step4Said:
    'Slack vous envoie un e-mail quand il est prêt. Ouvrez le lien de l’e-mail et cliquez sur Prêt pour le téléchargement pour enregistrer le .zip.',
  exportReady: '✉ Votre exportation Slack est prête',
  workspaceExport: 'Exportation de l’espace de travail · .zip',
  readyForDownload: 'Prêt pour le téléchargement',
  step5: 'Importez-le ici',
  step5Said: 'De retour ici, cliquez sur Importer depuis Slack, choisissez le .zip, sélectionnez le canal et cliquez sur Importer.',
  exampleChannel: '◉ #general · 120 jours',
}
