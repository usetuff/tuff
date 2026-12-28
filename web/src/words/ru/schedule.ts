import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'
import { plural } from './grammar.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Расписание',
  none: 'Без расписания',
  scheduleOf: (what: string) => `Расписание: ${what}`,
  at: 'Время',
  time: 'Время',
  hourly: 'Затем каждый час',
  takeOff: 'Не запускать по времени',
  next: (when: string) => `Следующий запуск: ${when}`,
  setBy: (name: string) => `Настроил(а): ${name}`,
  paused: 'Приостановлено. Задайте время снова, чтобы возобновить.',
  stopped: (n: number) => `Остановлено: ${n} неудачных запусков подряд. Задайте время снова, чтобы возобновить.`,
  checksIn: (name: string) => `${name}: выполнит при следующей проверке своих задач.`,
  setUpRunner: 'Настроить раннер',
  inRepeat: (said: string) => `Расписание: ${said}`,
  runNow: 'Запустить сейчас',
  runNowOf: (what: string) => `Запустить сейчас: ${what}`,
  ran: 'Запущено. Агент скоро возьмётся за задачу.',
  tooSoon: 'Последний запуск был меньше 15 минут назад. Попробуйте позже.',
  couldntRun: 'Не удалось запустить. Попробуйте ещё раз.',
  agentPaused: 'Агент на этой задаче приостановлен. Нажмите «Продолжить», чтобы он продолжил.',
  tryRun: 'Пробный запуск',
  tryRunOf: (what: string) => `Пробный запуск: ${what}. Агент ничего не изменит и расскажет, что бы сделал`,
  tried: 'Пробный запуск начат. Агент расскажет, что бы сделал, и ничего не изменит.',
  cantTry: 'Сейчас ни один агент здесь не может сделать пробный запуск. Возможно, кто-то уже работает над этой задачей.',
  couldntTry: 'Не удалось начать пробный запуск. Попробуйте ещё раз.',
  scheduledBy: (name: string) => `По расписанию · настроил(а): ${name}`,
  runNowBy: (name: string) => `Запуск вручную: ${name}`,
  tryRunBy: (name: string) => `Пробный запуск: ${name}`,
  wouldDo: 'Что бы сделал агент',
  wouldDoSeen: 'Это видят все, кто видит эту задачу.',
  trialGaveWay: 'Остановлен: вместо него начался настоящий запуск',
  trialUnsupported: 'Его CLI не умеет делать пробный запуск',
  trialNoToken: 'Пробный запуск не получил доступ только для чтения',
  missed: 'Пропущен: раннер не был подключён',
  skipped: 'Пропущен',
  /* *По будням в 09:00*, *Каждый день, каждые 2 часа с 08:00*. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Каждый час'
      const n = at.hours
      /* Every hour, or every n: a rule, not a count. */
      const every =
        n === 1
          ? 'каждый час'
          : plural(n, { one: `каждый ${n} час`, few: `каждые ${n} часа`, many: `каждые ${n} часов`, other: `каждые ${n} часа` })
      return `${at.days}, ${every} с ${at.time}`
    }
    return `${at.days} в ${at.time}`
  },
}
