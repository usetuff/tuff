import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Դատարկ ալիքներ',
  nobody: 'Այս ալիքում ոչ ոք չկա',
  open: 'Բացել նախագծի համար',
  remove: 'Ջնջել',
  reveals: (project: string) => `«${project}» նախագծի բոլոր մասնակիցները կտեսնեն այս ալիքի հաղորդագրություններն ու ֆայլերը։`,
  cancel: 'Չեղարկել',
  failed: 'Չհաջողվեց փոխել ալիքը։ Նորից փորձեք։',
}
