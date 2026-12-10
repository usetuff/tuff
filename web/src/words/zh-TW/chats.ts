import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: '聊天',
  start: '新增聊天',
  left: '已離開的人',
  leftAbout: '他們已被移出工作區或已刪除帳號。你仍然可以閱讀這些聊天。',
  direct: '私訊',
  unread: '未讀',
  markAllRead: '全部標示為已讀',
  noUnread: '沒有未讀訊息',
}
