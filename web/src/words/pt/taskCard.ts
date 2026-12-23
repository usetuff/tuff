import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'Esta tarefa foi excluída ou você não tem acesso a ela.',
  age: (n: number) => `${n} d`,
  created: (date: string) => `Criada em ${date}`,
  updated: (date: string) => `Atualizada em ${date}`,
  completed: (title: string) => `Tarefa concluída: ${title}`,
  completeAsk: (title: string) => `Concluir “${title}”?`,
  completeParts: (n: number) =>
    one(n) ? `${n} subtarefa aberta também será concluída.` : `${n} subtarefas abertas também serão concluídas.`,
  complete: 'Concluir',
}
