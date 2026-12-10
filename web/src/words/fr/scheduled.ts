import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Programmer l’envoi',
  later: 'Programmer pour plus tard',
  tomorrowAt: (time: string) => `Demain à ${time}`,
  mondayAt: (time: string) => `Lundi à ${time}`,
  custom: 'Heure personnalisée',
  set: 'Programmer',
  heading: 'Programmés',
  sends: (when: string) => `Envoi ${when}`,
  sendNow: 'Envoyer maintenant',
  edit: 'Modifier',
  reschedule: 'Modifier l’heure',
  remove: 'Supprimer',
  seeAll: (n: number) => `Tout afficher (${n})`,
  notSent: 'Non envoyé',
  roomLost: 'Vous ne pouvez pas envoyer de messages dans cette discussion.',
  threadLost: 'Le message auquel il répond a été supprimé.',
  failed: 'Il n’a pas pu être envoyé.',
  goneRoom: 'Une discussion dont vous ne faites plus partie',
  inThread: 'Réponse dans un fil',
  past: 'Cette heure est déjà passée.',
  couldNot: 'Impossible de programmer le message. Réessayez.',
  couldNotSend: 'Impossible d’envoyer le message. Réessayez.',
}
