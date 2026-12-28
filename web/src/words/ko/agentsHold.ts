import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: '에이전트가 중지되었어요.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: '에이전트 다시 켜기',
  stopAll: '모든 에이전트 중지',
  stopAllEllipsis: '모든 에이전트 중지…',
  stopHint: '이 워크스페이스의 모든 에이전트를 한 번에 중지해요.',
  stoppedHead: '에이전트가 중지되었어요',
  stoppedHint: '다시 켤 때까지 어떤 에이전트도 작업하지 않아요.',
  ask: '모든 에이전트를 중지할까요?',
  going: '진행 중인 작업이 중지돼요. 저절로 다시 시작되지 않아요.',
  nothingNew: '새로 시작되는 작업이 없어요. 에이전트에게 맡긴 작업은 다시 켤 때까지 기다려요.',
  schedules: '예약 실행도 기다려요. 그동안 놓친 실행은 건너뛰어요.',
  reading: '에이전트, MCP 연결, API 토큰은 읽을 수 있지만 아무것도 변경할 수 없어요.',
  deleted: '삭제되는 것은 없어요.',
  stopping: '중지하는 중…',
  couldntStop: '에이전트를 중지하지 못했어요. 다시 시도해 주세요.',
  couldntTurnOn: '에이전트를 켜지 못했어요. 다시 시도해 주세요.',
}
