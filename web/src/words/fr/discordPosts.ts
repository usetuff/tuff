import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Adresse du webhook',
  where: 'Dans Discord, ouvrez les paramètres du canal, puis Intégrations → Webhooks, et copiez l’adresse du webhook.',
  willPost:
    'Les nouvelles tâches, les tâches terminées, les commentaires et les annonces de ce projet seront publiés dans ce canal. Tous ses membres pourront les lire, même s’ils ne sont pas dans Tuff.',
  post: 'Publier dans Discord',
  posting: (name: string, who: string) => `Publication par le webhook « ${name} », choisi par ${who}.`,
  stopped: 'Arrêté : Tuff ne peut plus publier dans ce canal. Collez à nouveau l’adresse d’un webhook.',
  stop: 'Arrêter la publication',
  noChannel: 'Aucun canal',
  ownerSets: 'Le propriétaire de l’espace de travail peut le configurer.',
}
