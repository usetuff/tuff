import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

/* The agent's name always stands first or after a colon, so it is never declined. */
export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'Додати до поточної роботи',
  nowHint: (name: string) => `${name} прочитає між кроками`,
  next: 'Наступний запуск',
  nextHint: (name: string) => `${name} прочитає, коли цей запуск завершиться`,
  restart: 'Перезапустити',
  restartHint: 'Зупиняє цей запуск і починає знову з вашим повідомленням',
  notSent: (name: string) => `Не надіслано: ${name}`,
  notSentHint: 'Лише коментар. Агент його не отримає, якщо ви його не згадаєте.',
  how: (name: string) => `Як отримає ${name}`,
  waitingFor: (name: string) => `Чекає на наступний запуск: ${name}`,
  sentWhenContinues: 'Буде надіслано, коли робота продовжиться',
  edit: 'Редагувати',
  remove: 'Прибрати',
  couldntRemove: 'Не вдалося прибрати. Спробуйте ще раз.',
  sent: (name: string) => `Надіслано: ${name}`,
  waits: (name: string) => `Чекає на наступний запуск: ${name}`,
  restarting: (name: string) => `${name} перезапуститься з ним`,
  got: (name: string) => `Отримано: ${name}`,
  removed: (name: string) => `Прибрано з черги: ${name}`,
}
