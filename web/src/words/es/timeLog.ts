import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Abrir registro de tiempo',
  back: 'Configuración',
  title: 'Registro de tiempo',
  when: 'Fechas',
  thisWeek: 'Esta semana',
  lastWeek: 'La semana pasada',
  thisMonth: 'Este mes',
  lastMonth: 'El mes pasado',
  custom: 'Personalizado',
  from: 'Desde',
  to: 'Hasta',
  total: 'Total',
  people: 'Personas',
  everyone: 'Todos',
  noTask: 'Sin tarea',
  deletedTask: 'Tarea eliminada',
  someone: 'Alguien',
  nothing: 'No se ha registrado tiempo en estas fechas.',
  nothingTheirs: (name: string) => `${name} no registró tiempo en estas fechas.`,
  more: 'Mostrar más',
  couldNotLoad: 'No se pudo cargar el registro de tiempo. Inténtalo de nuevo.',
  onlyTheirs: (name: string) => `Mostrar solo el tiempo de ${name}`,
}
