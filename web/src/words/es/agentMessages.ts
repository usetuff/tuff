import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'Añadir al trabajo en curso',
  nowHint: (name: string) => `${name} lo lee entre un paso y otro`,
  next: 'Próxima ejecución',
  nextHint: (name: string) => `${name} lo lee cuando termine esta ejecución`,
  restart: 'Reiniciar',
  restartHint: 'Detiene esta ejecución y vuelve a empezar con tu mensaje',
  notSent: (name: string) => `No enviado a ${name}`,
  notSentHint: 'Solo un comentario. No llega al agente a menos que lo menciones.',
  how: (name: string) => `Cómo lo recibe ${name}`,
  waitingFor: (name: string) => `Esperando la próxima ejecución de ${name}`,
  sentWhenContinues: 'Se envía cuando continúe',
  edit: 'Editar',
  remove: 'Quitar',
  couldntRemove: 'No se pudo quitar. Inténtalo de nuevo.',
  sent: (name: string) => `Enviado a ${name}`,
  waits: (name: string) => `Espera la próxima ejecución de ${name}`,
  restarting: (name: string) => `${name} se reiniciará con él`,
  got: (name: string) => `${name} lo ha recibido`,
  removed: (name: string) => `Quitado de la cola de ${name}`,
}
