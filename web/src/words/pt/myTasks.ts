import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: 'Atribuídas',
  created: 'Criadas',
  subscribed: 'Seguindo',
  noneAssigned: 'Nenhuma tarefa atribuída a você',
  noneAssignedBody: 'As tarefas atribuídas a você em qualquer projeto aparecem aqui.',
  noneCreated: 'Nenhuma tarefa criada por você',
  noneCreatedBody: 'As tarefas que você cria em qualquer projeto aparecem aqui.',
  noneSubscribed: 'Nenhuma tarefa seguida',
  noneSubscribedBody: 'Você segue as tarefas que cria ou comenta, e elas aparecem aqui.',
  noActivity: 'Nenhuma atividade ainda',
  noActivityBody: 'As tarefas que você cria, altera, conclui ou comenta aparecem aqui, das mais recentes para as mais antigas.',
}
