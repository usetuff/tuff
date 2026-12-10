/* This language's counting, lists, numbers, durations and dates, from Intl — `data/grammar.ts`. */
import { grammarOf, type Spelled } from '../../data/grammar.js'

export { onLinuxApp } from '../../data/grammar.js'

/**
 * What `Intl` says in `hy-AM`, for the browsers built without Armenian —
 * Chrome, Edge and the desktop app, where every date, list and number
 * would otherwise come out in American English (`Spelled` in
 * `data/grammar.ts`). Every value is CLDR 48's, from `common/main/hy.xml`
 * in the unicode-org/cldr repository (tag `release-48`), and from
 * `root.xml` where Armenian inherits: `MMMM d` beside a day, the clock's
 * `HH:mm`, a list's middle comma. The patterns with a weekday or a full
 * month are the short ones with the field widened, as ICU derives them.
 * `web/test/spelled.test.ts` holds every one to Node's full ICU, which
 * carries the same release.
 */
export const SPELLED: Spelled = {
  cldr: '48',
  months: {
    wide: [
      'հունվարի',
      'փետրվարի',
      'մարտի',
      'ապրիլի',
      'մայիսի',
      'հունիսի',
      'հուլիսի',
      'օգոստոսի',
      'սեպտեմբերի',
      'հոկտեմբերի',
      'նոյեմբերի',
      'դեկտեմբերի',
    ],
    alone: [
      'հունվար',
      'փետրվար',
      'մարտ',
      'ապրիլ',
      'մայիս',
      'հունիս',
      'հուլիս',
      'օգոստոս',
      'սեպտեմբեր',
      'հոկտեմբեր',
      'նոյեմբեր',
      'դեկտեմբեր',
    ],
    short: ['հնվ', 'փտվ', 'մրտ', 'ապր', 'մյս', 'հնս', 'հլս', 'օգս', 'սեպ', 'հոկ', 'նոյ', 'դեկ'],
  },
  weekdays: {
    wide: ['կիրակի', 'երկուշաբթի', 'երեքշաբթի', 'չորեքշաբթի', 'հինգշաբթի', 'ուրբաթ', 'շաբաթ'],
    short: ['կիր', 'երկ', 'երք', 'չրք', 'հնգ', 'ուր', 'շբթ'],
    narrow: ['Կ', 'Ե', 'Ե', 'Չ', 'Հ', 'Ո', 'Շ'],
  },
  dates: {
    MMMd: 'd MMM',
    yMMMd: 'd MMM, y թ.',
    MMMMd: 'MMMM d',
    yMMMMd: 'd MMMM, y թ.',
    MMMMEEEEd: 'MMMM d, EEEE',
    yMMMMEEEEd: 'y թ. MMMM d, EEEE',
    yMMMM: 'y թ․ LLLL',
    yMMM: 'y թ. LLL',
    Md: 'dd.MM',
    dateTime: '{1}, {0}',
  },
  time: {
    Hm: 'H:mm',
    HHmm: 'HH:mm',
    sameDay: '{0}–{1}',
    apart: '{0} – {1}',
  },
  lists: {
    and: '{0} և {1}',
    or: '{0} կամ {1}',
    middle: '{0}, {1}',
    units: '{0} {1}',
  },
  relative: {
    minute: { said: { 0: 'այս րոպեին' }, past: { other: '{0} րոպե առաջ' }, future: { other: '{0} րոպեից' } },
    hour: { said: { 0: 'այս ժամին' }, past: { other: '{0} ժամ առաջ' }, future: { other: '{0} ժամից' } },
    day: {
      said: { '-2': 'նախանցյալ օրը', '-1': 'երեկ', 0: 'այսօր', 1: 'վաղը', 2: 'վաղը չէ մյուս օրը' },
      past: { other: '{0} օր առաջ' },
      future: { other: '{0} օրից' },
    },
  },
  units: {
    hour: { other: '{0} ժ' },
    minute: { other: '{0} ր' },
  },
  numbers: {
    decimal: ',',
    group: ' ',
    minimumGrouping: 2,
    compact: { thousand: '{0} հզր', million: '{0} մլն', billion: '{0} մլրդ', trillion: '{0} տրլն' },
    currency: '{0} ¤',
  },
}

export const grammar = grammarOf('hy', SPELLED)
export const { LOCALE, one, plural, count, orList, andList, duration } = grammar
