import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: '현재 작업에 추가',
  nowHint: (name: string) => `${name}에서 단계 사이에 읽어요`,
  next: '다음 실행',
  nextHint: (name: string) => `${name}에서 이번 실행이 끝나면 읽어요`,
  restart: '다시 시작',
  restartHint: '이번 실행을 멈추고 내 메시지로 다시 시작해요',
  notSent: (name: string) => `${name}에 보내지 않음`,
  notSentHint: '댓글로만 남아요. 에이전트를 멘션하지 않으면 전달되지 않아요.',
  how: (name: string) => `${name}에 전달하는 방법`,
  waitingFor: (name: string) => `${name}의 다음 실행 대기 중`,
  sentWhenContinues: '계속하면 전송돼요',
  edit: '편집',
  remove: '제거',
  couldntRemove: '제거하지 못했어요. 다시 시도해 주세요.',
  sent: (name: string) => `${name}에 보냄`,
  waits: (name: string) => `${name}의 다음 실행 대기 중`,
  restarting: (name: string) => `${name}에서 이 메시지로 다시 시작해요`,
  got: (name: string) => `${name}에 전달됨`,
  removed: (name: string) => `${name}의 대기열에서 제거됨`,
}
