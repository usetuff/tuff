import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: '暂无项目。',
  whatAProjectIs: '一个项目把它的任务、聊天、文档和公告集中在一处。',
  archive: '归档',
  more: '更多',
  moveToBin: '移到回收站',
  unarchive: '取消归档',
  restore: '恢复',
  deletePermanently: '永久删除',
  pressAgain: '再按一次',
  archivedOn: (day: string) => `${day} 归档`,
  deletedOn: (day: string, left: string) => `${day} 删除 · ${left}`,
  lessThanADay: '剩余不到 1 天',
  daysLeft: (n: number) => `剩余 ${n} 天`,
}
