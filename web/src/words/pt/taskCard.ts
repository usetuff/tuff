import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Esta tarefa foi excluída ou você não tem acesso a ela.',
  age: (n: number) => `${n} d`,
  created: (date: string) => `Criada em ${date}`,
  updated: (date: string) => `Atualizada em ${date}`,
}
