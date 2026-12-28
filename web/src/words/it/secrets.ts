import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Sembra una chiave. Gli agenti e tutte le persone del progetto la vedranno.',
  inRoom: 'Sembra una chiave. Gli agenti e tutte le persone in questa conversazione la vedranno.',
  removeIt: 'Rimuovila',
  sendAnyway: 'Invia comunque',
  keepIt: 'Tienila',
}
