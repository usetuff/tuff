import type * as en from '../runWindow.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const RUN_WINDOW: Words<typeof en.RUN_WINDOW> = {
  open: (name: string) => `Abrir la ejecución de ${name}`,
  title: (name: string) => `Ejecución de ${name}`,
  close: 'Cerrar',
  passedBy: (name: string) => `${name} la movió a su lista`,
  unblockedBy: (name: string) => `Desbloqueada por ${name}`,
  messageFrom: (name: string) => `Mensaje de ${name}`,
  startedAt: (when: string) => `Empezó ${when}`,
  took: (time: string) => `Duró ${time}`,
  going: (time: string) => `Trabajando desde hace ${time}`,
  on: (machine: string) => `en ${machine}`,
  files: (n: number) => (one(n) ? `${n} archivo cambiado` : `${n} archivos cambiados`),
  commands: (n: number) => (one(n) ? `${n} comando` : `${n} comandos`),
  showFiles: 'Mostrar los archivos que cambió',
  showCommands: 'Mostrar los comandos que ejecutó',
  model: 'Modelo',
  tools: 'Herramientas',
  show: 'Mostrar',
  all: 'Todo',
  messages: 'Mensajes',
  toolsFilter: 'Herramientas',
  filesFilter: 'Archivos',
  commandsFilter: 'Comandos',
  errors: 'Errores',
  find: 'Buscar en esta ejecución',
  someOf: (n: number, of: number) => `${n} de ${of} pasos`,
  noMatch: 'Ningún paso coincide.',
  showAll: (n: number) => `Mostrar las ${n} líneas`,
  showLess: 'Mostrar menos',
}
