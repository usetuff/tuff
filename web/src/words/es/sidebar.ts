import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Mensajes directos',
  chat: 'Conversaciones',
  moreProjects: (n: number) => (one(n) ? `${n} proyecto más` : `${n} proyectos más`),
  moreChats: (n: number) => (one(n) ? `${n} conversación más` : `${n} conversaciones más`),
  showInList: 'Mostrar en la lista',
  hide: 'Ocultar',
  hidden: 'Ocultas',
  leaveChannel: 'Salir del canal',
  leaveName: (room: string) => `¿Salir de #${room}?`,
  leaveChosen: (room: string) => `Dejarás de ver #${room}. Alguien del canal puede volver a añadirte.`,
  leaveOpen: (room: string) =>
    `#${room} sigue abierto a todos los del proyecto. Pasa a Más conversaciones y solo recibirás notificaciones cuando alguien te mencione.`,
  leave: 'Salir',
  leaving: 'Saliendo…',
  cancel: 'Cancelar',
  couldntLeave: 'No se pudo salir. Inténtalo de nuevo.',
  showLess: 'Mostrar menos',
}
