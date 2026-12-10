import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: '작업 만들기',
  deleteTasks: '작업 삭제',
  createChannels: '채널 만들기',
  deleteChannels: '채널 삭제',
  editOthers: '다른 사람의 작업 편집',
  changeSettings: '설정 변경',
  editOthersHint: '다른 사람의 공지, 문서, 댓글도 포함',
  deleteTasksHint: '다른 사람의 문서, 파일, 링크도 포함',
}
