import type * as en from '../scheduled.js'
import type { Words } from '../../data/words.js'

export const SCHEDULED: Words<typeof en.SCHEDULED> = {
  schedule: 'Պլանավորել հաղորդագրությունը',
  later: 'Պլանավորել ավելի ուշ',
  tomorrowAt: (time: string) => `Վաղը, ժամը ${time}`,
  mondayAt: (time: string) => `Երկուշաբթի, ժամը ${time}`,
  custom: 'Այլ ժամ',
  set: 'Պլանավորել',
  heading: 'Պլանավորված',
  sends: (when: string) => `Կուղարկվի՝ ${when}`,
  sendNow: 'Ուղարկել հիմա',
  edit: 'Խմբագրել',
  reschedule: 'Փոխել ժամը',
  remove: 'Ջնջել',
  seeAll: (n: number) => `Տեսնել բոլոր ${n}-ը`,
  notSent: 'Չի ուղարկվել',
  roomLost: 'Դուք չեք կարող հաղորդագրություններ ուղարկել այդ չատում։',
  threadLost: 'Այն հաղորդագրությունը, որին պատասխանում է, ջնջվել է։',
  failed: 'Չհաջողվեց ուղարկել։',
  goneRoom: 'Չատ, որում այլևս չեք',
  inThread: 'Պատասխան շղթայում',
  past: 'Այդ ժամն արդեն անցել է։',
  couldNot: 'Չհաջողվեց պլանավորել հաղորդագրությունը։ Նորից փորձեք։',
  couldNotSend: 'Չհաջողվեց ուղարկել հաղորդագրությունը։ Նորից փորձեք։',
}
