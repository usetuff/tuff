import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Похоже на ключ. Его увидят агенты и все в проекте.',
  inRoom: 'Похоже на ключ. Его увидят агенты и все в этом чате.',
  removeIt: 'Убрать',
  sendAnyway: 'Всё равно отправить',
  keepIt: 'Оставить',
}
