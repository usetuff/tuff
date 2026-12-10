import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Пустые каналы',
  nobody: 'В этом канале никого нет',
  open: 'Открыть для проекта',
  remove: 'Удалить',
  reveals: (project: string) => `Все в проекте «${project}» увидят сообщения и файлы этого канала.`,
  cancel: 'Отмена',
  failed: 'Не удалось изменить канал. Попробуйте ещё раз.',
}
