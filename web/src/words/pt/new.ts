import type * as en from '../new.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const NEW: Words<typeof en.NEW> = {
  projectName: 'Nome do projeto',
  waitingForUpload: 'Aguardando o fim do upload…',
  toCreate: '⌘↵ para criar',
  theNewTask: 'a nova tarefa',
  taskTitle: 'Título da tarefa',
  noList: 'Sem lista',
  noOne: 'Ninguém',
  labels: (n: number) => (one(n) ? `${n} etiqueta` : `${n} etiquetas`),
  dueOfNewTask: 'Prazo da nova tarefa',
  startOfNewTask: 'Data de início da nova tarefa',
  postTitle: 'Título do comunicado',
  writePost: 'Escreva seu comunicado…',
  post: 'Publicar',
  saveDraft: 'Salvar rascunho',
  toPost: '⌘↵ para publicar',
  createMore: 'Criar outras',
  taskCreated: 'Tarefa criada',
  openIt: 'Abrir',
  startFrom: 'Começar de um modelo',
  noTemplates: 'Nenhum modelo ainda',
  noTemplatesHint: 'Salve uma tarefa como modelo pelo menu ⋯ dela.',
  templateOptions: (name: string) => `Opções de ${name}`,
  templateName: 'Nome do modelo',
  rename: 'Renomear',
  deleteTemplate: 'Excluir modelo',
  addsSubtasks: (n: number) => (one(n) ? `Adiciona ${n} subtarefa` : `Adiciona ${n} subtarefas`),
}
