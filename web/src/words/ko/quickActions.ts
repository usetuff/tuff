import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: '빠른 작업',
  on: (handle: string) => `빠른 작업 · ${handle}`,
  mine: '내 작업',
  projects: '프로젝트 공용',
  none: '“검토해 줘”나 “테스트를 작성해 줘”처럼 자주 보내는 요청을 저장하세요.',
  add: '새 빠른 작업',
  edit: (name: string) => `${name} 편집`,
  name: '이름',
  text: '요청할 내용',
  agent: '에이전트',
  noAgent: '에이전트 없음',
  shared: '프로젝트의 모두에게',
  send: '댓글로 보내기',
  sent: '보냄',
  agentGone: '이 작업의 에이전트가 이 프로젝트에 없습니다.',
  tooMany: '최대 20개까지 저장할 수 있습니다. 먼저 하나를 삭제하세요.',
  failed: '실패했습니다. 다시 시도하세요.',
}
