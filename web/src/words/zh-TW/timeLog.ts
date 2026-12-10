import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: '開啟工時紀錄',
  back: '設定',
  title: '工時紀錄',
  when: '日期',
  thisWeek: '本週',
  lastWeek: '上週',
  thisMonth: '本月',
  lastMonth: '上個月',
  custom: '自訂',
  from: '從',
  to: '至',
  total: '總計',
  people: '成員',
  everyone: '所有人',
  noTask: '無任務',
  deletedTask: '已刪除的任務',
  someone: '某人',
  nothing: '這段日期內沒有記錄工時。',
  nothingTheirs: (name: string) => `${name} 在這段日期內沒有記錄工時。`,
  more: '顯示更多',
  couldNotLoad: '無法載入工時紀錄，請再試一次。',
  onlyTheirs: (name: string) => `只顯示 ${name} 的工時`,
}
