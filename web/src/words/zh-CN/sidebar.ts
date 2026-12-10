import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: '私信',
  chat: '聊天',
  moreProjects: (n: number) => `另外 ${n} 个项目`,
  moreChats: (n: number) => `另外 ${n} 个聊天`,
  showInList: '在列表中显示',
  hide: '隐藏',
  hidden: '已隐藏',
  leaveChannel: '退出频道',
  leaveName: (room: string) => `退出 #${room}？`,
  leaveChosen: (room: string) => `你将不再看到 #${room}。频道中的人可以重新添加你。`,
  leaveOpen: (room: string) => `#${room} 仍对项目中的所有人开放。它会移到“更多聊天”，只有在有人提及你时才会通知你。`,
  leave: '退出',
  leaving: '正在退出…',
  cancel: '取消',
  couldntLeave: '无法退出，请重试。',
  showLess: '收起',
}
