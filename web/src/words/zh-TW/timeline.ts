import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: '時間軸',
  scale: '刻度',
  weeks: '週',
  months: '月',
  today: '今天',
  namesWidth: '任務名稱寬度',
  fold: (list: string) => `收合 ${list}`,
  unfold: (list: string) => `展開 ${list}`,
  span: (title: string, from: string, to: string) => `${title}，${from} 至 ${to}`,
  clearDates: '移除日期',
  showDates: (day: string) => `顯示日期 · ${day}`,
  dueOnly: (title: string, day: string) => `${title}，${day} 截止`,
  startOnly: (title: string, day: string) => `${title}，${day} 開始`,
}
