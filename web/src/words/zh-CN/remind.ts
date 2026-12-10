import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: '提醒',
  remindMe: '提醒我',
  reminderSet: (when: string) => `提醒：${when}`,
  noReminder: '无提醒',
  remindMeAbout: (title: string) => `提醒我 ${title}`,
  laterToday: '今天晚些时候',
  tomorrow: '明天',
  nextWeek: '下周',
  pick: '选择日期和时间',
  date: '日期',
  time: '时间',
  set: '设置提醒',
  remove: '移除提醒',
  today: '今天',
  dayAt: (day: string, time: string) => `${day} ${time}`,
  past: '这个时间已经过了。',
  couldNotSet: '无法设置提醒，请重试。',
}
