import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: '返回公告',
  subscribe: '关注',
  subscribed: '已关注',
  gone: '此公告不可用。它可能已被删除，或在你没有加入的项目中。',
  unsaved: '无法保存，请重试。你的更改仍在这里。',
  more: '更多',
  linkCopied: '链接已复制',
  couldNotCopy: '无法复制链接',
  copyLink: '复制链接',
  deletePost: '删除公告',
  editPost: '编辑公告',
  doneEditing: '完成',
  deleteTheirs: (who: string) => `要为所有人删除 ${who} 的公告吗？删除后可以立即撤销。`,
  deleted: (title: string) => `已删除 ${title}`,
  keep: '取消',
  deleteIt: '删除',
  asked: (schedule: string) => ` · ${schedule}提问`,
  whatAbout: '这是关于什么的？',
  nothingWritten: '还没有写任何内容。',
  draft: '草稿',
  publish: '发布',
  draftOnlyYou: '只有你能看到此草稿',
  couldNotPublish: '无法发布，请重试。',
}
