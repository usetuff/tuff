import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: 'Discussions',
  start: 'Nouvelle discussion',
  left: 'Personnes parties',
  leftAbout:
    'Ces personnes ont été retirées de l’espace de travail ou ont supprimé leur compte. Vous pouvez toujours lire ces discussions.',
  direct: 'Message direct',
  unread: 'Non lus',
  markAllRead: 'Tout marquer comme lu',
  noUnread: 'Aucun message non lu',
}
