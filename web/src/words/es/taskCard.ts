import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Esta tarea se ha eliminado o no tienes acceso a ella.',
  age: (n: number) => `${n} d`,
  created: (date: string) => `Creada el ${date}`,
  updated: (date: string) => `Actualizada el ${date}`,
}
