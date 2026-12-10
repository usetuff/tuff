import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Message direct',
  chat: 'Discussions',
  moreProjects: (n: number) => (one(n) ? `${n} autre projet` : `${n} autres projets`),
  moreChats: (n: number) => (one(n) ? `${n} autre conversation` : `${n} autres conversations`),
  showInList: 'Réafficher',
  hide: 'Masquer',
  hidden: 'Masquées',
  leaveChannel: 'Quitter le canal',
  leaveName: (room: string) => `Quitter #${room}\u00a0?`,
  leaveChosen: (room: string) => `Vous ne verrez plus #${room}. Une personne du canal pourra vous rajouter.`,
  leaveOpen: (room: string) =>
    `#${room} reste ouvert à toutes les personnes du projet. Il passe dans les autres conversations, et vous n’êtes notifié que si quelqu’un vous mentionne.`,
  leave: 'Quitter',
  leaving: 'Départ…',
  cancel: 'Annuler',
  couldntLeave: 'Impossible de quitter. Réessayez.',
  showLess: 'Afficher moins',
}
