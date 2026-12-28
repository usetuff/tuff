import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Ժամանակա\u00adցույց',
  none: 'Պլանավորված չէ',
  scheduleOf: (what: string) => `Ժամանակացույց՝ ${what}`,
  at: 'Ժամը',
  time: 'Ժամ',
  hourly: 'Դրանից հետո ամեն ժամ',
  takeOff: 'Չգործարկել որոշակի ժամի',
  next: (when: string) => `Հաջորդ գործարկումը՝ ${when}`,
  setBy: (name: string) => `Սահմանել է՝ ${name}`,
  paused: 'Դադարեցված է։ Նորից սահմանեք ժամը՝ վերսկսելու համար։',
  stopped: (n: number) => `Կանգնեցված է՝ ${n} անհաջող գործարկում անընդմեջ։ Նորից սահմանեք ժամը՝ վերսկսելու համար։`,
  checksIn: (name: string) => `${name} կանի դա, երբ հաջորդ անգամ ստուգի իր առաջադրանքները։`,
  setUpRunner: 'Կարգավորել runner',
  inRepeat: (said: string) => `Ժամանակացույց՝ ${said}`,
  runNow: 'Գործարկել հիմա',
  runNowOf: (what: string) => `Գործարկել հիմա՝ ${what}`,
  ran: 'Սկսված է։ Գործակալը շուտով կզբաղվի դրանով։',
  tooSoon: 'Այն գործարկվել է 15 րոպեից քիչ առաջ։ Փորձեք ավելի ուշ։',
  couldntRun: 'Չհաջողվեց գործարկել։ Նորից փորձեք։',
  agentPaused: 'Գործակալը դադարեցված է այս առաջադրանքում։ Սեղմեք «Շարունակել»՝ որ այն շարունակի։',
  tryRun: 'Փորձնական',
  tryRunOf: (what: string) => `Փորձնական գործարկում՝ ${what}։ Գործակալը ոչինչ չի փոխում և ասում է, թե ինչ կաներ`,
  tried: 'Փորձնականը սկսված է։ Գործակալը կասի, թե ինչ կաներ, առանց որևէ բան փոխելու։',
  cantTry: 'Այստեղ ոչ մի գործակալ հիմա չի կարող փորձնական անել։ Հնարավոր է՝ մեկն արդեն աշխատում է այս առաջադրանքի վրա։',
  couldntTry: 'Չհաջողվեց սկսել փորձնականը։ Նորից փորձեք։',
  scheduledBy: (name: string) => `Ըստ ժամանակացույցի · սահմանել է՝ ${name}`,
  runNowBy: (name: string) => `Գործարկել է հիմա՝ ${name}`,
  tryRunBy: (name: string) => `Փորձնական՝ ${name}`,
  wouldDo: 'Ինչ կաներ',
  wouldDoSeen: 'Սա կարող է կարդալ յուրաքանչյուր ոք, ով տեսնում է այս առաջադրանքը։',
  trialGaveWay: 'Կանգնեցված է․ դրա փոխարեն սկսվեց իրական գործարկում',
  trialUnsupported: 'Դրա CLI-ն չի կարող փորձնական գործարկում անել',
  trialNoToken: 'Փորձնականը չստացավ միայն կարդալու մուտքը',
  missed: 'Բաց է թողնված․ runner-ը միացված չէր',
  skipped: 'Բաց է թողնված',
  /* *Աշխատանքային օրերին, ժամը 09:00*, *Ամեն օր, 2 ժամը մեկ՝ սկսած ժամը 08:00*:
     the time takes no ending where a zone may follow it. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Ամեն ժամ'
      const every = at.hours === 1 ? 'ամեն ժամ' : `${at.hours} ժամը մեկ`
      return `${at.days}, ${every}՝ սկսած ժամը ${at.time}`
    }
    return `${at.days}, ժամը ${at.time}`
  },
}
