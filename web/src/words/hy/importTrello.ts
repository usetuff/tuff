import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Trello-ի տախտակի արտահանում',
  where: 'Trello-ում բացեք տախտակի ընտրացանկը → Share → Export as JSON, և ընտրեք ֆայլն այստեղ։ Այն կարդացվում է այս դիտարկիչում։',
  choose: 'Ընտրել ֆայլ',
  reading: 'Կարդացվում է…',
  notBoard: 'Սա Trello-ի տախտակի արտահանում չէ։',
  tooBig: 'Այդ ֆայլը 200 ՄԲ-ից մեծ է։',
  tooMany: 'Այդ տախտակն ունի 20 000-ից ավելի քարտ։',
  board: (cards: number, comments: number) => `${count(cards)} քարտ, ${count(comments)} մեկնաբանություն`,
  archived: 'Բերել արխիվացված քարտերը',
  archivedHint: (n: number) => `${count(n)} արխիվացված քարտ կտեղափոխվի Archived անունով ցուցակ։`,
  loses: 'Վերբեռնված ֆայլերը կանվանվեն քարտի հղումով։ Trello-ի վերջին 1000 գործողությունից ավելի հին մեկնաբանությունները կմնան Trello-ում։',
  hint: 'Տախտակը դառնում է նախագիծ՝ իր ցուցակներով, քարտերով և դրանց համարներով, պիտակներով, ամսաթվերով, ստուգաթերթերով և մեկնաբանություններով։',
  sending: (n: number, of: number) => `Ներմուծվում է… ${count(n)}՝ ${count(of)}-ից`,
  keepOpen: 'Պահեք այս էջը բաց, մինչև ավարտը։',
}
