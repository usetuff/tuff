import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: '提醒',
  remindMe: '提醒我',
  reminderSet: (when: string) => `提醒：${when}`,
  noReminder: '未設定提醒',
  remindMeAbout: (title: string) => `提醒我：${title}`,
  laterToday: '今天稍晚',
  tomorrow: '明天',
  nextWeek: '下週',
  pick: '選擇日期和時間',
  date: '日期',
  time: '時間',
  set: '設定提醒',
  remove: '移除提醒',
  today: '今天',
  dayAt: (day: string, time: string) => `${day} ${time}`,
  past: '這個時間已經過了。',
  couldNotSet: '無法設定提醒，請再試一次。',
}
