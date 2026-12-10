import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Назад до оголошень',
  subscribe: 'Підписатися',
  subscribed: 'Ви підписані',
  gone: 'Це оголошення недоступне. Можливо, його видалили або воно в проєкті, учасником якого ви не є.',
  unsaved: 'Не вдалося зберегти. Спробуйте ще раз — ваші зміни нікуди не ділися.',
  more: 'Більше',
  linkCopied: 'Посилання скопійовано',
  couldNotCopy: 'Не вдалося скопіювати посилання',
  copyLink: 'Копіювати посилання',
  deletePost: 'Видалити оголошення',
  editPost: 'Редагувати оголошення',
  doneEditing: 'Готово',
  deleteTheirs: (who: string) => `Видалити оголошення (автор: ${who}) для всіх? Одразу після цього дію можна скасувати.`,
  deleted: (title: string) => `Видалено: ${title}`,
  keep: 'Скасувати',
  deleteIt: 'Видалити',
  asked: (schedule: string) => ` · запитання: ${schedule}`,
  whatAbout: 'Про що це?',
  nothingWritten: 'Поки нічого не написано.',
  draft: 'Чернетка',
  publish: 'Опублікувати',
  draftOnlyYou: 'Цю чернетку бачите лише ви',
  couldNotPublish: 'Не вдалося опублікувати. Спробуйте ще раз.',
}
