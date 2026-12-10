import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: 'Նախագծեր դեռ չկան։',
  whatAProjectIs: 'Նախագիծը մեկ տեղում է պահում իր առաջադրանքները, չատը, փաստաթղթերն ու հայտարարությունները։',
  archive: 'Արխիվացնել',
  more: 'Ավելին',
  moveToBin: 'Տեղափոխել աղբարկղ',
  unarchive: 'Հանել արխիվից',
  restore: 'Վերականգնել',
  deletePermanently: 'Ընդմիշտ ջնջել',
  pressAgain: 'Սեղմեք ևս մեկ անգամ',
  archivedOn: (day: string) => `արխիվացվել է՝ ${day}`,
  deletedOn: (day: string, left: string) => `ջնջվել է՝ ${day} · ${left}`,
  lessThanADay: 'մնացել է մեկ օրից պակաս',
  daysLeft: (n: number) => `մնացել է ${n} օր`,
}
