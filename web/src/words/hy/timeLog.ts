import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: 'Բացել ժամանակի հաշվառումը',
  back: 'Կարգավորումներ',
  title: 'Ժամանակի հաշվառում',
  when: 'Ամսաթվեր',
  thisWeek: 'Այս շաբաթ',
  lastWeek: 'Անցյալ շաբաթ',
  thisMonth: 'Այս ամիս',
  lastMonth: 'Անցյալ ամիս',
  custom: 'Այլ',
  from: 'Սկսած',
  to: 'Մինչև',
  total: 'Ընդամենը',
  people: 'Մարդիկ',
  everyone: 'Բոլորը',
  noTask: 'Առանց առաջադրանքի',
  deletedTask: 'Ջնջված առաջադրանք',
  someone: 'Ինչ-որ մեկը',
  nothing: 'Այս ամսաթվերին ժամանակ չի գրանցվել։',
  nothingTheirs: (name: string) => `${name} այս ամսաթվերին ժամանակ չի գրանցել։`,
  more: 'Ցույց տալ ավելին',
  couldNotLoad: 'Չհաջողվեց բեռնել ժամանակի հաշվառումը։ Նորից փորձեք։',
  onlyTheirs: (name: string) => `Ցույց տալ միայն այս մարդու ժամանակը՝ ${name}`,
}
