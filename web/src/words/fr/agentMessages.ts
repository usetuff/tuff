import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'Ajouter au travail en cours',
  nowHint: (name: string) => `${name} le lit entre deux étapes`,
  next: 'Prochaine exécution',
  nextHint: (name: string) => `${name} le lit quand cette exécution se termine`,
  restart: 'Redémarrer',
  restartHint: 'Arrête cette exécution et recommence avec votre message',
  notSent: (name: string) => `Non envoyé à ${name}`,
  notSentHint: 'Un simple commentaire. Il n’atteint l’agent que si vous le mentionnez.',
  how: (name: string) => `Comment ${name} le reçoit`,
  waitingFor: (name: string) => `En attente de la prochaine exécution de ${name}`,
  sentWhenContinues: 'Envoyé à la reprise',
  edit: 'Modifier',
  remove: 'Retirer',
  couldntRemove: 'Impossible de le retirer. Réessayez.',
  sent: (name: string) => `Envoyé à ${name}`,
  waits: (name: string) => `Attend la prochaine exécution de ${name}`,
  restarting: (name: string) => `${name} va redémarrer avec`,
  got: (name: string) => `${name} l’a reçu`,
  removed: (name: string) => `Retiré de la file de ${name}`,
}
