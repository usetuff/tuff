import type * as en from '../chats.js'
import type { Words } from '../../data/words.js'

export const CHATS: Words<typeof en.CHATS> = {
  head: '채팅',
  start: '새 채팅',
  left: '나간 사람',
  leftAbout: '워크스페이스에서 제거되었거나 계정을 삭제한 사람이에요. 이 채팅은 계속 읽을 수 있어요.',
  direct: '다이렉트',
  unread: '읽지 않음',
  markAllRead: '모두 읽음으로 표시',
  noUnread: '읽지 않은 메시지가 없어요',
}
