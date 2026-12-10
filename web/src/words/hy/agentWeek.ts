import type * as en from '../agentWeek.js'
import type { Words } from '../../data/words.js'

export const AGENT_WEEK: Words<typeof en.AGENT_WEEK> = {
  thisWeek: 'Այս շաբաթ',
  thisMonth: 'Այս ամիս',
  week: 'Շաբաթ',
  month: 'Ամիս',
  took: 'Վերցրել է',
  finished: 'Կատարված',
  open: 'Բաց',
  questions: 'Հարցեր',
  nAnswered: (n: number) => `${n} պատասխանված`,
  tokens: 'Թոքեններ',
  noPrice: 'Առանց գնի',
  latest: 'Վերջինը',
  nothingThisWeek: 'Այս շաբաթ ոչինչ։',
  nothingThisMonth: 'Այս ամիս ոչինչ։',
  noTasks: 'Առաջադրանքներ չկան։',
  showMore: 'Ցույց տալ ավելին',
  nQuestions: (n: number) => `${n} հարց`,
  tile: (label: string, n: string) => `${label}՝ ${n}`,
}
