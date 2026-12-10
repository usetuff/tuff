import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: '聊天',
  start: '发起聊天',
  left: '已离开的人',
  leftAbout: '他们已被移出工作区或已删除账号。你仍可以查看这些聊天。',
  direct: '私信',
  unread: '未读',
  markAllRead: '全部标为已读',
  noUnread: '没有未读消息',
}
