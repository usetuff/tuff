import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: '时间线',
  scale: '刻度',
  weeks: '周',
  months: '月',
  today: '今天',
  namesWidth: '任务名称宽度',
  fold: (list: string) => `收起 ${list}`,
  unfold: (list: string) => `展开 ${list}`,
  span: (title: string, from: string, to: string) => `${title}，${from} 至 ${to}`,
  clearDates: '清除日期',
  showDates: (day: string) => `显示日期 · ${day}`,
  dueOnly: (title: string, day: string) => `${title}，${day} 截止`,
  startOnly: (title: string, day: string) => `${title}，${day} 开始`,
}
