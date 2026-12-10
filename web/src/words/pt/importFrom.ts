import type * as en from '../importFrom.js'
import type { Words } from '../../data/words.js'
import { LOCALE, one } from './grammar.js'

/* "a, b and c" — "a, b et c". */
const andList = (parts: string[], and: string) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${and} ${parts.at(-1)}`

/* A count as the reader writes numbers: 1,204 here, 1 204 in French. */
const count = (n: number) => n.toLocaleString(LOCALE)

export const IMPORT_FROM: Words<typeof en.IMPORT_FROM> = {
  head: 'Importar',
  linearHint: 'Cada equipe vira um projeto, com suas issues, números, status, etiquetas, sprints e comentários.',
  jiraHint: 'Cada projeto vem com suas issues e respectivos números, status, epics, subtarefas, sprints, comentários e anexos.',
  asanaHint: 'Cada projeto vem com suas seções, tarefas, subtarefas, tags, comentários e anexos.',
  linearKey: 'Chave de API do Linear',
  linearWhere: 'Crie uma no Linear → Settings → Security & access. Ela é usada só nesta importação e excluída quando ela termina.',
  jiraKey: 'Site do Jira, e-mail e token de API',
  jiraWhere: 'Crie um token em id.atlassian.com → Security → API tokens. Ele é usado só nesta importação e excluído quando ela termina.',
  jiraSite: 'Site do Jira',
  jiraEmail: 'E-mail',
  jiraToken: 'Token de API',
  asanaKey: 'Token de acesso pessoal do Asana',
  asanaWhere: 'Crie um no Asana → My settings → Apps → Developer apps. Ele é usado só nesta importação e excluído quando ela termina.',
  makeKey: 'Criar uma chave',
  makeToken: 'Criar um token',
  howToKey: 'Como criar uma chave',
  findTeams: 'Encontrar equipes',
  findProjects: 'Encontrar projetos',
  issues: (n: number) => `${n} ${n === 1 ? 'issue' : 'issues'}`,
  tasks: (n: number) => `${n} ${one(n) ? 'tarefa' : 'tarefas'}`,
  start: 'Importar',
  running: 'Importando…',
  brought: (n: number) => `${n} importados`,
  done: 'Concluído',
  failed: 'Interrompido',
  stop: 'Interromper importação',
  source: 'Importar de',
  attachments: 'Trazer anexos',
  attachmentsHint: 'Desativado é mais rápido. Os arquivos ficam só com o nome.',
  goOn: 'Continuar',
  goOnHint: 'Digite a chave de novo para continuar de onde parou.',
  paused: 'Pausada — escolha o mesmo arquivo para continuar.',
  whosWho: 'Quem é quem',
  whosWhoHint: 'Escolha quem cada pessoa é aqui. As tarefas dela são atribuídas a ela. Ninguém é adicionado ao espaço de trabalho.',
  nobody: 'Ninguém — manter o nome',
  whoIs: (name: string) => `Quem ${name} é aqui`,
  broughtAll: (parts: string[]) => `Importados: ${andList(parts, 'e')}.`,
  nTasks: (n: number) => `${count(n)} ${one(n) ? 'tarefa' : 'tarefas'}`,
  nComments: (n: number) => `${count(n)} ${one(n) ? 'comentário' : 'comentários'}`,
  nFiles: (n: number) => `${count(n)} ${one(n) ? 'arquivo' : 'arquivos'}`,
  nDocuments: (n: number) => `${count(n)} ${one(n) ? 'documento' : 'documentos'}`,
  nFolders: (n: number) => `${count(n)} ${one(n) ? 'pasta' : 'pastas'}`,
  leftBehind: 'Ficou de fora:',
  filesBig: (n: number) => `${count(n)} ${one(n) ? 'arquivo' : 'arquivos'} com mais de 10 MB`,
  filesWithheld: (n: number, from: string) => `${count(n)} ${one(n) ? 'arquivo' : 'arquivos'} que o ${from} não forneceu`,
  filesNamed: (n: number) => `${count(n)} ${one(n) ? 'arquivo só com o nome, não importado' : 'arquivos só com o nome, não importados'}`,
  commentsCapped: (n: number) => `${count(n)} ${one(n) ? 'comentário' : 'comentários'} além do que uma tarefa comporta`,
  commentsOlder: (from: string) => `comentários mais antigos, que a exportação do ${from} não inclui`,
  flattened: (n: number) => `${count(n)} ${one(n) ? 'página' : 'páginas'} com mais de quatro pastas de profundidade, na quarta`,
  named: (n: number) => `${count(n)} ${one(n) ? 'tarefa' : 'tarefas'} com pessoas mantidas como nomes`,
  numbersTaken: (numbers: string) => `tarefas cujo número já estava em uso aqui (${numbers})`,
  partsLeft: (n: number) => `${count(n)} ${one(n) ? 'subtarefa cuja tarefa não veio' : 'subtarefas cuja tarefa não veio'}`,
  itemsPartial: (n: number, from: string) =>
    `${count(n)} ${one(n) ? 'tarefa' : 'tarefas'} cujos comentários ou arquivos o ${from} não forneceu`,
  someoneElses: 'Iniciada por outra pessoa',
  goOnFile: 'Escolha o mesmo arquivo para continuar.',
  several: (from: string) => `Várias pessoas podem estar em uma tarefa, como no ${from}.`,
}
