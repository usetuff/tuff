import type * as en from '../projects.js'
import type { Words } from '../../data/words.js'

export const PROJECTS_SAID: Words<typeof en.PROJECTS_SAID> = {
  noProjectsYet: '還沒有專案。',
  whatAProjectIs: '專案會把任務、聊天、文件和公告集中在一處。',
  archive: '封存',
  more: '更多',
  moveToBin: '移到垃圾桶',
  unarchive: '取消封存',
  restore: '還原',
  deletePermanently: '永久刪除',
  pressAgain: '再按一次',
  archivedOn: (day: string) => `${day} 封存`,
  deletedOn: (day: string, left: string) => `${day} 刪除 · ${left}`,
  lessThanADay: '剩下不到 1 天',
  daysLeft: (n: number) => `剩下 ${n} 天`,
}
