import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: '私訊',
  chat: '聊天',
  moreProjects: (n: number) => `還有 ${n} 個專案`,
  moreChats: (n: number) => `還有 ${n} 個聊天`,
  showInList: '在清單中顯示',
  hide: '隱藏',
  hidden: '已隱藏',
  leaveChannel: '離開頻道',
  leaveName: (room: string) => `要離開 #${room} 嗎？`,
  leaveChosen: (room: string) => `你將不會再看到 #${room}。頻道中的人可以再把你加回來。`,
  leaveOpen: (room: string) => `#${room} 仍會開放給專案中的所有人。它會移到「更多聊天」，只有在有人提及你時才會通知你。`,
  leave: '離開',
  leaving: '正在離開…',
  cancel: '取消',
  couldntLeave: '無法離開，請再試一次。',
  showLess: '顯示較少',
}
