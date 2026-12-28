import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Agendamento',
  none: 'Não agendada',
  scheduleOf: (what: string) => `Agendamento de ${what}`,
  at: 'Às',
  time: 'Hora',
  hourly: 'A cada hora depois disso',
  takeOff: 'Não executar em horário fixo',
  next: (when: string) => `Próxima execução: ${when}`,
  setBy: (name: string) => `Agendada por ${name}`,
  paused: 'Pausada. Defina o horário de novo para reativar.',
  stopped: (n: number) => `Interrompido após ${n} falhas seguidas. Defina o horário de novo para reativar.`,
  checksIn: (name: string) => `${name} faz isso na próxima vez que verificar as tarefas.`,
  setUpRunner: 'Configurar um runner',
  inRepeat: (said: string) => `Agendamento: ${said}`,
  runNow: 'Executar agora',
  runNowOf: (what: string) => `Executar ${what} agora`,
  ran: 'Iniciada. O agente vai assumir em breve.',
  tooSoon: 'Ela foi executada há menos de 15 minutos. Tente novamente mais tarde.',
  couldntRun: 'Não foi possível executar. Tente novamente.',
  agentPaused: 'O agente está pausado nesta tarefa. Clique em Continuar para ele seguir.',
  tryRun: 'Teste',
  tryRunOf: (what: string) => `Testar ${what}: o agente não altera nada e diz o que faria`,
  tried: 'Teste iniciado. O agente vai dizer o que faria, sem alterar nada.',
  cantTry: 'Nenhum agente pode fazer um teste agora. Talvez um já esteja trabalhando nesta tarefa.',
  couldntTry: 'Não foi possível iniciar o teste. Tente novamente.',
  scheduledBy: (name: string) => `Agendada · por ${name}`,
  runNowBy: (name: string) => `Executada agora por ${name}`,
  tryRunBy: (name: string) => `Teste por ${name}`,
  wouldDo: 'O que faria',
  wouldDoSeen: 'Todos que podem ver esta tarefa podem ler isto.',
  trialGaveWay: 'Interrompido: uma execução real tomou o lugar',
  trialUnsupported: 'O CLI dele não faz testes',
  trialNoToken: 'O teste não conseguiu o acesso somente leitura',
  missed: 'Ignorada: o runner não estava conectado',
  skipped: 'Ignorada',
  /* *Todos os dias úteis às 09:00*, *à 01:00* — the article is the hour's, one o'clock singular. */
  said: (at: TimeWords): string => {
    const one = at.clock.startsWith('01:')
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'A cada hora'
      const every = at.hours === 1 ? 'a cada hora' : `a cada ${at.hours} horas`
      return `${at.days}, ${every} a partir ${one ? 'da' : 'das'} ${at.time}`
    }
    return `${at.days} ${one ? 'à' : 'às'} ${at.time}`
  },
}
