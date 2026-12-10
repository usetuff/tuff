import type * as en from '../timeLog.js'
import type { Words } from '../../data/words.js'

export const TIME_LOG: Words<typeof en.TIME_LOG> = {
  open: '打开工时记录',
  back: '设置',
  title: '工时记录',
  when: '日期',
  thisWeek: '本周',
  lastWeek: '上周',
  thisMonth: '本月',
  lastMonth: '上月',
  custom: '自定义',
  from: '从',
  to: '至',
  total: '合计',
  people: '成员',
  everyone: '所有人',
  noTask: '无任务',
  deletedTask: '已删除的任务',
  someone: '某人',
  nothing: '这段日期内没有记录工时。',
  nothingTheirs: (name: string) => `${name} 在这段日期内没有记录工时。`,
  more: '显示更多',
  couldNotLoad: '无法加载工时记录，请重试。',
  onlyTheirs: (name: string) => `只显示 ${name} 的工时`,
}
