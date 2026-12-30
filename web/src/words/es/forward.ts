import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Reenviar',
  head: 'Reenviar mensaje',
  find: 'Canal o persona',
  channels: 'Canales',
  people: 'Personas',
  nothing: 'No hay nada ni nadie con ese nombre.',
  note: 'Añade una nota',
  closed: 'Este mensaje es de una conversación privada.',
  oneWillRead: (who: string) => `${who} podrá leer este mensaje y abrir sus archivos.`,
  oneWillReadOnly: (who: string) => `${who} podrá leer este mensaje.`,
  everyoneWillRead: (where: string) => `Todas las personas de ${where} podrán leer este mensaje y abrir sus archivos.`,
  everyoneWillReadOnly: (where: string) => `Todas las personas de ${where} podrán leer este mensaje.`,
  sent: (where: string) => `Reenviado a ${where}`,
  forwarded: 'Reenviado',
  from: (where: string) => `De ${where}`,
  fromDirect: 'De un mensaje directo',
  full: 'El espacio de trabajo no tiene más almacenamiento, así que no se pueden enviar los archivos.',
  failed: 'No se pudo reenviar el mensaje. Inténtalo de nuevo.',
}
