import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'
import { plural } from './grammar.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Розклад',
  none: 'Не заплановано',
  scheduleOf: (what: string) => `Розклад: ${what}`,
  at: 'О',
  time: 'Час',
  hourly: 'Щогодини після цього',
  takeOff: 'Не запускати за розкладом',
  next: (when: string) => `Наступний запуск: ${when}`,
  setBy: (name: string) => `Налаштував(-ла): ${name}`,
  paused: 'Призупинено. Задайте час знову, щоб відновити.',
  stopped: (n: number) => `Зупинено: ${n} невдалих запусків поспіль. Задайте час знову, щоб відновити.`,
  checksIn: (name: string) => `${name} зробить це, коли наступного разу перевірятиме свої завдання.`,
  setUpRunner: 'Налаштувати runner',
  inRepeat: (said: string) => `Розклад: ${said}`,
  runNow: 'Запустити зараз',
  runNowOf: (what: string) => `Запустити зараз: ${what}`,
  ran: 'Запущено. Агент невдовзі візьметься до роботи.',
  tooSoon: 'Останній запуск був менш ніж 15 хвилин тому. Спробуйте пізніше.',
  couldntRun: 'Не вдалося запустити. Спробуйте ще раз.',
  agentPaused: 'Агента призупинено на цьому завданні. Натисніть «Продовжити», щоб він працював далі.',
  tryRun: 'Пробний запуск',
  tryRunOf: (what: string) => `Пробний запуск: ${what}. Агент нічого не змінює й розповідає, що зробив би`,
  tried: 'Пробний запуск почато. Агент розповість, що зробив би, нічого не змінюючи.',
  cantTry: 'Зараз жоден агент тут не може виконати пробний запуск. Можливо, хтось уже працює над цим завданням.',
  couldntTry: 'Не вдалося почати пробний запуск. Спробуйте ще раз.',
  scheduledBy: (name: string) => `За розкладом · налаштував(-ла): ${name}`,
  runNowBy: (name: string) => `Запустив(-ла) зараз: ${name}`,
  tryRunBy: (name: string) => `Пробний запуск: ${name}`,
  wouldDo: 'Що зробив би агент',
  wouldDoSeen: 'Це може прочитати кожен, хто бачить це завдання.',
  trialGaveWay: 'Зупинено: замість нього почався справжній запуск',
  trialUnsupported: 'Його CLI не підтримує пробних запусків',
  trialNoToken: 'Пробний запуск не отримав доступу лише для читання',
  missed: 'Пропущено: runner не був підключений',
  skipped: 'Пропущено',
  /* *У робочі дні о 09:00*, *Щодня, кожні 2 години з 08:00*. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Щогодини'
      const every = plural(at.hours, {
        one: at.hours < 2 ? 'щогодини' : `кожну ${at.hours} годину`,
        few: `кожні ${at.hours} години`,
        many: `кожні ${at.hours} годин`,
        other: `кожні ${at.hours} години`,
      })
      return `${at.days}, ${every} з ${at.time}`
    }
    return `${at.days} о ${at.time}`
  },
}
