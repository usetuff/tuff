import type * as en from '../versionHistory.js'
import type { Words } from '../../data/words.js'

/* As Google Docs says them in Korean. */
export const VERSION_HISTORY: Words<typeof en.VERSION_HISTORY> = {
  title: '버전 기록',
  current: '현재 버전',
  earliest: '가장 오래된 저장 버전',
  restoredFrom: (n: number) => `버전 ${n}에서 복원됨`,
  restore: '이 버전 복원',
  restoring: '복원하는 중…',
  restored: '버전이 복원되었어요',
  couldNotRestore: '이 버전을 복원하지 못했어요. 다시 시도해 주세요.',
  couldNotLoad: '버전 기록을 불러오지 못했어요. 다시 시도해 주세요.',
  empty: '아직 이전 버전이 없어요. 문서를 편집하면 버전이 저장돼요.',
  emptyBody: '이 버전은 비어 있어요.',
}
