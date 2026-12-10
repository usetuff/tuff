import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: 'Տարբերակների պատմություն',
  current: 'Ընթացիկ տարբերակ',
  earliest: 'Ամենահին պահված տարբերակը',
  restoredFrom: (n: number) => `Վերականգնված է ${n}-րդ տարբերակից`,
  restore: 'Վերականգնել այս տարբերակը',
  restoring: 'Վերականգնվում է…',
  restored: 'Տարբերակը վերականգնված է',
  couldNotRestore: 'Չհաջողվեց վերականգնել այս տարբերակը։ Նորից փորձեք։',
  couldNotLoad: 'Չհաջողվեց բեռնել տարբերակների պատմությունը։ Նորից փորձեք։',
  empty: 'Նախկին տարբերակներ դեռ չկան։ Տարբերակները պահվում են փաստաթուղթը խմբագրելիս։',
  emptyBody: 'Այս տարբերակը դատարկ է։',
}
