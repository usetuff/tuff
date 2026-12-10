import type * as en from '../remind.js'
import type { Words } from '../../data/words.js'

export const REMIND: Words<typeof en.REMIND> = {
  reminder: '리마인더',
  remindMe: '리마인더 설정',
  reminderSet: (when: string) => `리마인더: ${when}`,
  noReminder: '설정된 리마인더 없음',
  remindMeAbout: (title: string) => `${title} 리마인더 설정`,
  laterToday: '오늘 늦게',
  tomorrow: '내일',
  nextWeek: '다음 주',
  pick: '날짜 및 시간 선택',
  date: '날짜',
  time: '시간',
  set: '리마인더 설정',
  remove: '리마인더 삭제',
  today: '오늘',
  dayAt: (day: string, time: string) => `${day} ${time}`,
  past: '이미 지난 시간이에요.',
  couldNotSet: '리마인더를 설정하지 못했어요. 다시 시도해 주세요.',
}
