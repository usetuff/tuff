import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Agendar mensagem',
  later: 'Agendar para mais tarde',
  tomorrowAt: (time: string) => `Amanhã às ${time}`,
  mondayAt: (time: string) => `Segunda-feira às ${time}`,
  custom: 'Horário personalizado',
  set: 'Agendar',
  heading: 'Agendadas',
  sends: (when: string) => `Envio ${when}`,
  sendNow: 'Enviar agora',
  edit: 'Editar',
  reschedule: 'Alterar horário',
  remove: 'Excluir',
  seeAll: (n: number) => `Ver todas (${n})`,
  notSent: 'Não enviada',
  roomLost: 'Você não pode enviar mensagens nessa conversa.',
  threadLost: 'A mensagem que ela responde foi excluída.',
  failed: 'Não foi possível enviá-la.',
  goneRoom: 'Uma conversa da qual você não faz mais parte',
  inThread: 'Resposta em um tópico',
  past: 'Esse horário já passou.',
  couldNot: 'Não foi possível agendar a mensagem. Tente novamente.',
  couldNotSend: 'Não foi possível enviar a mensagem. Tente novamente.',
}
