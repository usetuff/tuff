import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'Não há canais nessa exportação.',
  notAnExport: 'Não foi possível ler este arquivo como uma exportação do Slack. Use o .zip de Importar/exportar dados no Slack.',
  stopped: 'A importação parou no meio. As mensagens que chegaram foram mantidas, mas o restante não pode ser adicionado aqui.',
  attachedInSlack: (name: string) => `Anexado no Slack: ${name}`,
  importFromSlack: 'Importar do Slack',
  howTo: 'Como exportar do Slack',
  progress: (done: number, of: number, what: 'files' | 'messages') =>
    `${done} de ${of} ${what === 'files' ? (one(of) ? 'arquivo' : 'arquivos') : one(of) ? 'mensagem' : 'mensagens'}`,
  brings: 'Importa tópicos, nomes, horários e arquivos.',
  import: 'Importar',
  days: (n: number) => (one(n) ? `${n} dia` : `${n} dias`),
  gotIt: 'Entendi',
  freePlan:
    'Uma exportação padrão inclui só os canais públicos. Canais privados e mensagens diretas exigem um plano pago do Slack e a aprovação do Slack para exportar todas as conversas. No plano gratuito do Slack, a exportação cobre os últimos 90 dias de mensagens e arquivos.',
  step1: 'Abra as configurações do espaço de trabalho',
  step1Said:
    'No Slack, em um computador, clique em Admin na barra lateral e depois em Configurações do espaço de trabalho. Só proprietários e administradores do espaço de trabalho do Slack podem fazer isso.',
  home: 'Início',
  dms: 'DMs',
  admin: 'Admin',
  manageMembers: 'Gerenciar membros',
  workspaceSettings: 'Configurações do espaço de trabalho',
  billing: 'Faturamento',
  step2: 'Segurança → Importar/exportar dados',
  step2Said: 'As configurações do espaço de trabalho abrem no navegador. Abra a aba Segurança e clique em Importar/exportar dados.',
  settings: 'Configurações',
  security: 'Segurança',
  permissions: 'Permissões',
  authentication: 'Autenticação',
  importExport: 'Importar/exportar dados',
  step3: 'Escolha as datas e clique em Iniciar exportação',
  step3Said:
    'Na aba Exportar, escolha um período ou mantenha Todo o histórico e clique em Iniciar exportação. O Slack cria o arquivo em segundo plano.',
  export: 'Exportar',
  dateRange: 'Período da exportação: Todo o histórico ▾',
  startExport: 'Iniciar exportação',
  step4: 'Baixe o .zip',
  step4Said: 'O Slack envia um e-mail quando estiver pronto. Abra o link do e-mail e clique em Pronto para download para salvar o .zip.',
  exportReady: '✉ Sua exportação do Slack está pronta',
  workspaceExport: 'Exportação do espaço de trabalho · .zip',
  readyForDownload: 'Pronto para download',
  step5: 'Importe aqui',
  step5Said: 'De volta aqui, clique em Importar do Slack, escolha o .zip, selecione o canal e clique em Importar.',
  exampleChannel: '◉ #general · 120 dias',
}
