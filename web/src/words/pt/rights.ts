import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: 'Criar tarefas',
  deleteTasks: 'Excluir tarefas',
  createChannels: 'Criar canais',
  deleteChannels: 'Excluir canais',
  editOthers: 'Editar tarefas dos outros',
  changeSettings: 'Alterar configurações',
  editOthersHint: 'Também os comunicados, documentos e comentários deles',
  deleteTasksHint: 'Também documentos, arquivos e links dos outros',
}
