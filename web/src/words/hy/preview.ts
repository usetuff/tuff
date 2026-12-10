import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Այն չափազանց մեծ է նախադիտման համար։ Ներբեռնեք՝ բացելու համար։',
  failed: 'Այս ֆայլի նախադիտումը հնարավոր չէ ցուցադրել։ Ներբեռնեք՝ բացելու համար։',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `Առաջին ${count(shown)} տողը` : `Առաջին ${count(shown)} տողը՝ ${count(total)}-ից`,
  firstColumns: (shown: number, total: number) => `առաջին ${count(shown)} սյունակը՝ ${count(total)}-ից`,
  rows: (total: number) => `${count(total)} տող`,
  emptySheet: 'Այս թերթը դատարկ է։',
  sheets: 'Թերթեր',
  picturesLeftOut: 'Որոշ պատկերներ այստեղ չեն ցուցադրվում։ Ներբեռնեք ֆայլը՝ դրանք տեսնելու համար։',
  emptyFile: 'Այս ֆայլը դատարկ է։',
}
