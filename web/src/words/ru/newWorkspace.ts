import type * as en from '../newWorkspace.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const NEW_WORKSPACE: Words<typeof en.NEW_WORKSPACE> = {
  addressTaken: 'Этот адрес только что заняли.',
  couldntCreate: 'Не удалось создать рабочее пространство. Попробуйте ещё раз.',
  onlyOwners: 'Создавать рабочие пространства могут только владельцы этого сервера.',
  newWorkspace: 'Новое рабочее пространство',
  creating: 'Создание…',
  create: 'Создать',
  name: 'Название',
  address: 'Адрес',
  icon: 'Значок',
  removePicture: 'Убрать изображение',
  symbol: 'Символ',
  firstLetter: 'Первая буква',
  colour: 'Цвет',
  uploadPicture: 'Загрузить изображение',
  available: 'Свободен',
  shape: 'Используйте от 3 до 40 букв, цифр и дефисов.',
  taken: 'Занят.',
  isAvailable: (slug: string) => `${slug} свободен`,
  goToWorkspace: 'Перейти в рабочее пространство',
  skip: 'Пропустить',
  sending: 'Отправка…',
  sendMany: (n: number) =>
    `Отправить ${count(n)} ${plural(n, { one: 'приглашение', few: 'приглашения', many: 'приглашений', other: 'приглашения' })}`,
  sendOne: 'Отправить приглашение',
  isReady: (name: string) => `Рабочее пространство «${name}» готово. Кого пригласить?`,
  peopleHint: 'На каждый адрес придёт приглашение по эл. почте, действующее 7 дней.',
  notSentOne: 'Это приглашение не отправлено.',
  notSentMany: (n: number) => `Не отправлено приглашений: ${count(n)}.`,
}
