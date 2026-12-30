import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Dirección del webhook',
  where: 'En Discord, abre los ajustes del canal, luego Integraciones → Webhooks, y copia la dirección del webhook.',
  willPost:
    'Las tareas nuevas, las tareas completadas, los comentarios y los anuncios de este proyecto se publicarán en ese canal. Cualquiera que esté en él puede leerlos, aunque no esté en Tuff.',
  post: 'Publicar en Discord',
  posting: (name: string, who: string) => `Se publica con el webhook «${name}», elegido por ${who}.`,
  stopped: 'Detenido: Tuff ya no puede publicar en este canal. Vuelve a pegar la dirección de un webhook.',
  stop: 'Dejar de publicar',
  noChannel: 'Sin canal',
  ownerSets: 'El propietario del espacio de trabajo puede configurarlo.',
}
