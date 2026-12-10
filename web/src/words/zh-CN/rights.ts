import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: '创建任务',
  deleteTasks: '删除任务',
  createChannels: '创建频道',
  deleteChannels: '删除频道',
  editOthers: '编辑他人的任务',
  changeSettings: '更改设置',
  editOthersHint: '也包括他人的公告、文档和评论',
  deleteTasksHint: '也包括他人的文档、文件和链接',
}
