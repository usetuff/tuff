import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'Ավելացնել ընթացիկ աշխատանքին',
  nowHint: (name: string) => `${name} կկարդա այն քայլերի միջև`,
  next: 'Հաջորդ գործարկում',
  nextHint: (name: string) => `${name} կկարդա այն, երբ ավարտի այս գործարկումը`,
  restart: 'Վերսկսել',
  restartHint: 'Կանգնեցնում է այս գործարկումը և սկսում նորից՝ Ձեր հաղորդագրությամբ',
  notSent: (name: string) => `Չի ուղարկվել՝ ${name}`,
  notSentHint: 'Միայն մեկնաբանություն։ Գործակալին չի հասնի, եթե չնշեք նրան։',
  how: (name: string) => `Ինչպես է ստանում՝ ${name}`,
  waitingFor: (name: string) => `Սպասում է հաջորդ գործարկմանը՝ ${name}`,
  sentWhenContinues: 'Կուղարկվի, երբ շարունակի',
  edit: 'Խմբագրել',
  remove: 'Հեռացնել',
  couldntRemove: 'Չհաջողվեց հեռացնել։ Նորից փորձեք։',
  sent: (name: string) => `Ուղարկվել է՝ ${name}`,
  waits: (name: string) => `Սպասում է հաջորդ գործարկմանը՝ ${name}`,
  restarting: (name: string) => `${name} կվերսկսի դրանով`,
  got: (name: string) => `${name} ստացել է այն`,
  removed: (name: string) => `Հեռացվել է հերթից՝ ${name}`,
}
