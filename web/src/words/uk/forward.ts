import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Переслати',
  head: 'Переслати повідомлення',
  find: 'Канал або людина',
  channels: 'Канали',
  people: 'Люди',
  nothing: 'Нічого й нікого з таким іменем.',
  note: 'Додати нотатку',
  closed: 'Це повідомлення із закритої розмови.',
  oneWillRead: (who: string) => `${who} зможе прочитати це повідомлення й відкрити його файли.`,
  oneWillReadOnly: (who: string) => `${who} зможе прочитати це повідомлення.`,
  everyoneWillRead: (where: string) => `Усі в ${where} зможуть прочитати це повідомлення й відкрити його файли.`,
  everyoneWillReadOnly: (where: string) => `Усі в ${where} зможуть прочитати це повідомлення.`,
  sent: (where: string) => `Переслано: ${where}`,
  forwarded: 'Переслано',
  from: (where: string) => `З ${where}`,
  fromDirect: 'З особистого повідомлення',
  full: 'У робочому просторі закінчилося місце, тому файли не надіслати.',
  failed: 'Не вдалося переслати повідомлення. Спробуйте ще раз.',
}
