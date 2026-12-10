import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `Sobre ${name}`,
  openTheirPage: 'Abrir su página en Personas y agentes',
  couldNotLoad: 'No se pudo cargar este perfil.',
  removed: 'Ya no está en este espacio de trabajo',
  removedSays: 'Sus mensajes y tareas se quedan donde estaban. No puede iniciar sesión en este espacio de trabajo.',
  localTime: (clock: string) => `${clock} hora local`,
  message: 'Enviar mensaje',
  projectsYouShare: 'Proyectos en común',
  nOpen: (n: number) => `${n} ${one(n) ? 'abierta' : 'abiertas'}`,
  nOverdue: (n: number) => `${n} ${one(n) ? 'vencida' : 'vencidas'}`,
  nDone: (n: number) => `${n} ${one(n) ? 'completada' : 'completadas'} en 30 días`,
  assignedTo: (self: boolean, name: string, n: number) =>
    `${self ? 'Asignadas a ti' : `Asignadas a ${name}`} · ${n} ${one(n) ? 'abierta' : 'abiertas'}`,
}
