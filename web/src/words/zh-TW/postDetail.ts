import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: '返回公告',
  subscribe: '追蹤',
  subscribed: '追蹤中',
  gone: '無法查看這則公告。它可能已刪除，或位於你沒有加入的專案中。',
  unsaved: '無法儲存，請再試一次。你的變更仍保留在這裡。',
  more: '更多',
  linkCopied: '已複製連結',
  couldNotCopy: '無法複製連結',
  copyLink: '複製連結',
  deletePost: '刪除公告',
  editPost: '編輯公告',
  doneEditing: '完成',
  deleteTheirs: (who: string) => `要為所有人刪除 ${who} 的公告嗎？刪除後可以立即復原。`,
  deleted: (title: string) => `已刪除 ${title}`,
  keep: '取消',
  deleteIt: '刪除',
  asked: (schedule: string) => ` · ${schedule}提問`,
  whatAbout: '這是關於什麼？',
  nothingWritten: '還沒有寫任何內容。',
  draft: '草稿',
  publish: '發布',
  draftOnlyYou: '只有你能看到這份草稿',
  couldNotPublish: '無法發布，請再試一次。',
}
