import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Назад к объявлениям',
  subscribe: 'Подписаться',
  subscribed: 'Вы подписаны',
  gone: 'Это объявление недоступно. Возможно, его удалили или оно в проекте, где вы не участник.',
  unsaved: 'Не удалось сохранить. Попробуйте ещё раз — ваши изменения на месте.',
  more: 'Ещё',
  linkCopied: 'Ссылка скопирована',
  couldNotCopy: 'Не удалось скопировать ссылку',
  copyLink: 'Копировать ссылку',
  deletePost: 'Удалить объявление',
  editPost: 'Изменить объявление',
  doneEditing: 'Готово',
  deleteTheirs: (who: string) => `Удалить объявление для всех? Автор: ${who}. Сразу после этого можно отменить.`,
  deleted: (title: string) => `Удалено: ${title}`,
  keep: 'Отмена',
  deleteIt: 'Удалить',
  asked: (schedule: string) => ` · опрос: ${schedule}`,
  whatAbout: 'О чём это?',
  nothingWritten: 'Пока ничего не написано.',
  draft: 'Черновик',
  publish: 'Опубликовать',
  draftOnlyYou: 'Этот черновик видите только вы',
  couldNotPublish: 'Не удалось опубликовать. Попробуйте ещё раз.',
}
