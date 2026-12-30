import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Փոխանցել',
  head: 'Փոխանցել հաղորդագրությունը',
  find: 'Ալիք կամ մարդ',
  channels: 'Ալիքներ',
  people: 'Մարդիկ',
  nothing: 'Այդ անունով ոչինչ չկա։',
  note: 'Ավելացնել նշում',
  closed: 'Այս հաղորդագրությունը փակ զրույցից է։',
  oneWillRead: (who: string) => `${who}-ը կկարողանա կարդալ այս հաղորդագրությունը և բացել դրա ֆայլերը։`,
  oneWillReadOnly: (who: string) => `${who}-ը կկարողանա կարդալ այս հաղորդագրությունը։`,
  everyoneWillRead: (where: string) => `${where}-ի բոլոր մասնակիցները կկարողանան կարդալ այս հաղորդագրությունը և բացել դրա ֆայլերը։`,
  everyoneWillReadOnly: (where: string) => `${where}-ի բոլոր մասնակիցները կկարողանան կարդալ այս հաղորդագրությունը։`,
  sent: (where: string) => `Փոխանցված է՝ ${where}`,
  forwarded: 'Փոխանցված',
  from: (where: string) => `Որտեղից՝ ${where}`,
  fromDirect: 'Անձնական հաղորդագրությունից',
  full: 'Աշխատանքային տարածքում տեղ չի մնացել, ուստի ֆայլերը հնարավոր չէ ուղարկել։',
  failed: 'Չհաջողվեց փոխանցել հաղորդագրությունը։ Փորձեք նորից։',
}
