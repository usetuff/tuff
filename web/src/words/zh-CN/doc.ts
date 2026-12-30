import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'

export const DOC: Words<typeof en.DOC> = {
  previous: '上一个',
  next: '下一个',
  markUp: '标注',
  arrow: '箭头',
  box: '方框',
  pen: '画笔',
  addToReply: '添加到回复',
  markFailed: '无法准备图片，请重试。',
  gone: (name: string) => `${name} — 已不可用`,
  privatePicture: '图片不可用',
  offline: (name: string) => `${name} — 离线时不可用`,
  downloadName: (name: string) => `下载 ${name}`,
  download: '下载',
  file: '文件',
  couldNotShow: '无法显示。',
  attachments: (n: number) => `${n} 个附件`,
  downloadAll: '全部下载',
  open: '打开',
}
