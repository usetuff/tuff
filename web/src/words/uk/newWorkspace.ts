import type * as en from '../newWorkspace.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

export const NEW_WORKSPACE: Words<typeof en.NEW_WORKSPACE> = {
  addressTaken: 'Цю адресу щойно зайняли.',
  couldntCreate: 'Не вдалося створити робочий простір. Спробуйте ще раз.',
  onlyOwners: 'Створювати робочі простори можуть лише власники цього сервера.',
  newWorkspace: 'Новий робочий простір',
  creating: 'Створення…',
  create: 'Створити робочий простір',
  name: 'Назва',
  address: 'Адреса',
  icon: 'Значок',
  removePicture: 'Прибрати зображення',
  symbol: 'Символ',
  firstLetter: 'Перша літера',
  colour: 'Колір',
  uploadPicture: 'Завантажити зображення',
  available: 'Вільна',
  shape: 'Від 3 до 40 літер, цифр і дефісів.',
  taken: 'Зайнята.',
  isAvailable: (slug: string) => `${slug} — вільна`,
  goToWorkspace: 'Перейти до робочого простору',
  skip: 'Пропустити',
  sending: 'Надсилання…',
  sendMany: (n: number) =>
    `Надіслати ${count(n)} ${plural(n, { one: 'запрошення', few: 'запрошення', many: 'запрошень', other: 'запрошення' })}`,
  sendOne: 'Надіслати запрошення',
  isReady: (name: string) => `«${name}» готовий. Кого ви хочете запросити?`,
  peopleHint: 'Кожна адреса отримає запрошення електронною поштою, дійсне 7 днів.',
  notSentOne: 'Це запрошення не надіслано.',
  notSentMany: (n: number) =>
    `Не надіслано ${count(n)} ${plural(n, { one: 'запрошення', few: 'запрошення', many: 'запрошень', other: 'запрошення' })}.`,
}
