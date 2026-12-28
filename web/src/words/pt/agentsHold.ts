import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'Os agentes estão parados.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'Ativar os agentes',
  stopAll: 'Parar todos os agentes',
  stopAllEllipsis: 'Parar todos os agentes…',
  stopHint: 'Para todos os agentes deste espaço de trabalho de uma vez.',
  stoppedHead: 'Os agentes estão parados',
  stoppedHint: 'Nenhum agente trabalha até você ativá-los de novo.',
  ask: 'Parar todos os agentes?',
  going: 'O trabalho em andamento é interrompido. Ele não recomeça sozinho.',
  nothingNew: 'Nada de novo começa. O trabalho passado aos agentes espera até você ativá-los.',
  schedules: 'Os agendamentos esperam. As execuções perdidas nesse meio-tempo são ignoradas.',
  reading: 'Agentes, conexões MCP e tokens de API podem ler, mas não podem alterar nada.',
  deleted: 'Nada é excluído.',
  stopping: 'Parando…',
  couldntStop: 'Não foi possível parar os agentes. Tente novamente.',
  couldntTurnOn: 'Não foi possível ativar os agentes. Tente novamente.',
}
