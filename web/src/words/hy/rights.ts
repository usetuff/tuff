import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: 'Ստեղծել առաջադրանքներ',
  deleteTasks: 'Ջնջել առաջադրանքներ',
  createChannels: 'Ստեղծել ալիքներ',
  deleteChannels: 'Ջնջել ալիքներ',
  editOthers: 'Խմբագրել ուրիշների առաջադրանքները',
  changeSettings: 'Փոխել կարգավորումները',
  editOthersHint: 'Նաև նրանց հայտարարությունները, փաստաթղթերն ու մեկնաբանությունները',
  deleteTasksHint: 'Նաև ուրիշների փաստաթղթերը, ֆայլերն ու հղումները',
}
