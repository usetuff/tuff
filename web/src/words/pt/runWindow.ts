import type * as en from '../runWindow.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const RUN_WINDOW: Words<typeof en.RUN_WINDOW> = {
  open: (name: string) => `Abrir a execução de ${name}`,
  title: (name: string) => `Execução de ${name}`,
  close: 'Fechar',
  passedBy: (name: string) => `Movida para a lista por ${name}`,
  unblockedBy: (name: string) => `Desbloqueada por ${name}`,
  messageFrom: (name: string) => `Mensagem de ${name}`,
  startedAt: (when: string) => `Iniciada ${when}`,
  took: (time: string) => `Duração: ${time}`,
  going: (time: string) => `Em execução há ${time}`,
  on: (machine: string) => `em ${machine}`,
  files: (n: number) => (one(n) ? `${n} arquivo alterado` : `${n} arquivos alterados`),
  commands: (n: number) => (one(n) ? `${n} comando` : `${n} comandos`),
  showFiles: 'Mostrar os arquivos alterados',
  showCommands: 'Mostrar os comandos executados',
  model: 'Modelo',
  tools: 'Ferramentas',
  show: 'Mostrar',
  all: 'Tudo',
  messages: 'Mensagens',
  toolsFilter: 'Ferramentas',
  filesFilter: 'Arquivos',
  commandsFilter: 'Comandos',
  errors: 'Erros',
  find: 'Pesquisar nesta execução',
  someOf: (n: number, of: number) => `${n} de ${of} etapas`,
  noMatch: 'Nenhuma etapa corresponde.',
  showAll: (n: number) => `Mostrar todas as ${n} linhas`,
  showLess: 'Mostrar menos',
}
