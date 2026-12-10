import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Անձնական հաղորդագրություններ',
  chat: 'Չատեր',
  moreProjects: (n: number) => `ևս ${n} նախագիծ`,
  moreChats: (n: number) => `ևս ${n} չատ`,
  showInList: 'Ցույց տալ ցուցակում',
  hide: 'Թաքցնել',
  hidden: 'Թաքցված',
  leaveChannel: 'Լքել ալիքը',
  leaveName: (room: string) => `Լքե՞լ #${room} ալիքը`,
  leaveChosen: (room: string) => `Դուք այլևս չեք տեսնի #${room} ալիքը։ Ալիքի անդամներից որևէ մեկը կարող է Ձեզ նորից ավելացնել։`,
  leaveOpen: (room: string) =>
    `#${room} ալիքը բաց է մնում նախագծի բոլոր մասնակիցների համար։ Այն կտեղափոխվի «Այլ չատեր» բաժին, և ծանուցում կստանաք միայն, երբ որևէ մեկը Ձեզ նշի։`,
  leave: 'Լքել',
  leaving: 'Լքում եք…',
  cancel: 'Չեղարկել',
  couldntLeave: 'Չհաջողվեց լքել։ Նորից փորձեք։',
  showLess: 'Ցույց տալ ավելի քիչ',
}
