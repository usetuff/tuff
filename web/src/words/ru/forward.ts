import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Переслать',
  head: 'Переслать сообщение',
  find: 'Канал или человек',
  channels: 'Каналы',
  people: 'Люди',
  nothing: 'Ничего и никого с таким именем.',
  note: 'Добавить заметку',
  closed: 'Это сообщение из закрытой переписки.',
  oneWillRead: (who: string) => `${who} сможет прочитать это сообщение и открыть его файлы.`,
  oneWillReadOnly: (who: string) => `${who} сможет прочитать это сообщение.`,
  everyoneWillRead: (where: string) => `Все в ${where} смогут прочитать это сообщение и открыть его файлы.`,
  everyoneWillReadOnly: (where: string) => `Все в ${where} смогут прочитать это сообщение.`,
  sent: (where: string) => `Переслано: ${where}`,
  forwarded: 'Переслано',
  from: (where: string) => `Из ${where}`,
  fromDirect: 'Из личного сообщения',
  full: 'В рабочем пространстве закончилось место, поэтому файлы не отправить.',
  failed: 'Не удалось переслать сообщение. Попробуйте ещё раз.',
}
