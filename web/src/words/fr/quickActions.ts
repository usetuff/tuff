import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Actions rapides',
  on: (handle: string) => `Actions rapides · ${handle}`,
  mine: 'À vous',
  projects: 'Celles du projet',
  none: 'Enregistrez une demande que vous envoyez souvent, comme « Relis ça » ou « Écris les tests ».',
  add: 'Nouvelle action rapide',
  edit: (name: string) => `Modifier ${name}`,
  name: 'Nom',
  text: 'Que demander',
  agent: 'Agent',
  noAgent: 'Aucun agent',
  shared: 'Pour tout le projet',
  send: 'Envoyer en commentaire',
  sent: 'Envoyé',
  agentGone: 'Son agent n’est pas sur ce projet.',
  tooMany: 'Vous pouvez en garder 20 au plus. Supprimez-en une d’abord.',
  failed: 'Ça n’a pas marché. Réessayez.',
}
