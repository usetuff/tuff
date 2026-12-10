import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

/* “a la 1:00”, “a las 9:00”: one o’clock alone takes the singular. */
const at = (time: string) => (time.startsWith('1:') ? `a la ${time}` : `a las ${time}`)

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Programar mensaje',
  later: 'Programar para más tarde',
  tomorrowAt: (time: string) => `Mañana ${at(time)}`,
  mondayAt: (time: string) => `El lunes ${at(time)}`,
  custom: 'Hora personalizada',
  set: 'Programar',
  heading: 'Programados',
  sends: (when: string) => `Se envía: ${when}`,
  sendNow: 'Enviar ahora',
  edit: 'Editar',
  reschedule: 'Cambiar hora',
  remove: 'Eliminar',
  seeAll: (n: number) => `Ver los ${n}`,
  notSent: 'No enviado',
  roomLost: 'No puedes enviar mensajes en esa conversación.',
  threadLost: 'Se ha eliminado el mensaje al que responde.',
  failed: 'No se pudo enviar.',
  goneRoom: 'Una conversación en la que ya no estás',
  inThread: 'Respuesta en un hilo',
  past: 'Esa hora ya ha pasado.',
  couldNot: 'No se pudo programar el mensaje. Inténtalo de nuevo.',
  couldNotSend: 'No se pudo enviar el mensaje. Inténtalo de nuevo.',
}
