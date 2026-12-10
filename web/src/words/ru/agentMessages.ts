import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'В текущую работу',
  nowHint: (name: string) => `${name}: прочитает между шагами`,
  next: 'В следующий запуск',
  nextHint: (name: string) => `${name}: прочитает, когда этот запуск закончится`,
  restart: 'Перезапустить',
  restartHint: 'Остановит этот запуск и начнёт заново с вашим сообщением',
  notSent: (name: string) => `Не отправлено агенту ${name}`,
  notSentHint: 'Просто комментарий. Агент его не получит, если вы его не упомянете.',
  how: (name: string) => `Как агент ${name} его получит`,
  waitingFor: (name: string) => `Ждёт следующего запуска · ${name}`,
  sentWhenContinues: 'Отправится, когда работа продолжится',
  edit: 'Изменить',
  remove: 'Убрать',
  couldntRemove: 'Не удалось убрать. Попробуйте ещё раз.',
  sent: (name: string) => `Отправлено агенту ${name}`,
  waits: (name: string) => `Ждёт следующего запуска · ${name}`,
  restarting: (name: string) => `${name}: перезапустится с ним`,
  got: (name: string) => `${name}: получено`,
  removed: (name: string) => `Убрано из очереди · ${name}`,
}
