import type * as en from '../timeline.js'
import type { Words } from '../../data/words.js'

export const TIMELINE: Words<typeof en.TIMELINE> = {
  timeline: '타임라인',
  scale: '단위',
  weeks: '주',
  months: '월',
  today: '오늘',
  namesWidth: '작업 이름 너비',
  fold: (list: string) => `${list} 접기`,
  unfold: (list: string) => `${list} 펼치기`,
  span: (title: string, from: string, to: string) => `${title}, ${from}~${to}`,
  clearDates: '날짜 제거',
  showDates: (day: string) => `날짜 보기 · ${day}`,
  dueOnly: (title: string, day: string) => `${title}, ${day} 마감`,
  startOnly: (title: string, day: string) => `${title}, ${day} 시작`,
}
