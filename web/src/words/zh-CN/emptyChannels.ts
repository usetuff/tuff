import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: '空频道',
  nobody: '此频道中没有人',
  open: '向项目开放',
  remove: '删除',
  reveals: (project: string) => `${project} 的所有人都将能看到此频道的消息和文件。`,
  cancel: '取消',
  failed: '无法更改频道，请重试。',
}
