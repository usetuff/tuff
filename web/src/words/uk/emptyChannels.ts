import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Порожні канали',
  nobody: 'У цьому каналі нікого немає',
  open: 'Відкрити для проєкту',
  remove: 'Видалити',
  reveals: (project: string) => `Усі учасники проєкту «${project}» побачать повідомлення та файли цього каналу.`,
  cancel: 'Скасувати',
  failed: 'Не вдалося змінити канал. Спробуйте ще раз.',
}
