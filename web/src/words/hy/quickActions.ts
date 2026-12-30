import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Արագ գործողություններ',
  on: (handle: string) => `Արագ գործողություններ · ${handle}`,
  mine: 'Ձերը',
  projects: 'Նախագծինը',
  none: 'Պահեք խնդրանքը, որը հաճախ եք ուղարկում, օրինակ՝ «Ստուգիր սա» կամ «Գրիր թեստերը»։',
  add: 'Նոր արագ գործողություն',
  edit: (name: string) => `Փոխել՝ ${name}`,
  name: 'Անուն',
  text: 'Ինչ խնդրել',
  agent: 'Գործակալ',
  noAgent: 'Առանց գործակալի',
  shared: 'Նախագծի բոլորի համար',
  send: 'Ուղարկել որպես մեկնաբանություն',
  sent: 'Ուղարկված է',
  agentGone: 'Դրա գործակալն այս նախագծում չէ։',
  tooMany: 'Կարող եք պահել մինչև 20։ Նախ ջնջեք մեկը։',
  failed: 'Չստացվեց։ Նորից փորձեք։',
}
