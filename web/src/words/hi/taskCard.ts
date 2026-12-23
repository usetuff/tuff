import type * as en from '../taskCard.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const TASK_CARD: Words<typeof en.TASK_CARD> = {
  gone: 'यह टास्क मिटा दिया गया है या आपके पास इसका ऐक्सेस नहीं है।',
  age: (n: number) => `${n} दिन`,
  created: (date: string) => `${date} को बनाया गया`,
  updated: (date: string) => `${date} को अपडेट किया गया`,
  completed: (title: string) => `टास्क पूरा हुआ: ${title}`,
  completeAsk: (title: string) => `“${title}” पूरा करें?`,
  completeParts: (n: number) => (one(n) ? `इसका ${n} खुला सबटास्क भी पूरा हो जाएगा।` : `इसके ${n} खुले सबटास्क भी पूरे हो जाएंगे।`),
  complete: 'पूरा करें',
}
