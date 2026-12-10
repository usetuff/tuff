import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `${name}՝ մանրամասներ`,
  openTheirPage: 'Բացել նրա էջը «Մարդիկ և գործակալներ» բաժնում',
  couldNotLoad: 'Չհաջողվեց բեռնել այս պրոֆիլը։',
  removed: 'Այլևս այս աշխատանքային տարածքում չէ',
  removedSays: 'Նրա հաղորդագրություններն ու առաջադրանքները մնում են իրենց տեղում։ Նա չի կարող մուտք գործել այս աշխատանքային տարածք։',
  localTime: (clock: string) => `${clock} տեղական ժամանակով`,
  message: 'Գրել',
  projectsYouShare: 'Ընդհանուր նախագծեր',
  nOpen: (n: number) => `${n} բաց`,
  nOverdue: (n: number) => `${n} ժամկետանց`,
  nDone: (n: number) => `${n} կատարված 30 օրում`,
  assignedTo: (self: boolean, name: string, n: number) => `${self ? 'Ձեզ նշանակված' : `Նշանակված՝ ${name}`} · ${n} բաց`,
}
