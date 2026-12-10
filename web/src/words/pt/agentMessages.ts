import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'Adicionar ao trabalho atual',
  nowHint: (name: string) => `${name} lê entre uma etapa e outra`,
  next: 'Próxima execução',
  nextHint: (name: string) => `${name} lê quando esta execução terminar`,
  restart: 'Reiniciar',
  restartHint: 'Interrompe esta execução e recomeça com sua mensagem',
  notSent: (name: string) => `Não enviado para ${name}`,
  notSentHint: 'Só um comentário. Ele só chega ao agente se você o mencionar.',
  how: (name: string) => `Como ${name} recebe`,
  waitingFor: (name: string) => `Aguardando a próxima execução de ${name}`,
  sentWhenContinues: 'Enviado quando continuar',
  edit: 'Editar',
  remove: 'Remover',
  couldntRemove: 'Não foi possível remover. Tente novamente.',
  sent: (name: string) => `Enviado para ${name}`,
  waits: (name: string) => `Aguarda a próxima execução de ${name}`,
  restarting: (name: string) => `${name} vai reiniciar com ela`,
  got: (name: string) => `${name} recebeu`,
  removed: (name: string) => `Removido da fila de ${name}`,
}
