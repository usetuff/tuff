import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: '예약 실행',
  none: '예약 안 됨',
  scheduleOf: (what: string) => `${what}의 예약 실행`,
  at: '시간',
  time: '시간',
  hourly: '그 후 1시간마다',
  takeOff: '정해진 시간에 실행 안 함',
  next: (when: string) => `다음 실행: ${when}`,
  setBy: (name: string) => `${name} 님이 설정함`,
  paused: '일시 중지됨. 다시 시작하려면 시간을 다시 설정하세요.',
  stopped: (n: number) => `${n}번 연속 실패해서 중지됐어요. 다시 시작하려면 시간을 다시 설정하세요.`,
  checksIn: (name: string) => `${name}에서 다음에 작업을 확인할 때 실행해요.`,
  setUpRunner: '러너 설정',
  inRepeat: (said: string) => `예약 실행: ${said}`,
  runNow: '지금 실행',
  runNowOf: (what: string) => `${what} 지금 실행`,
  ran: '시작했어요. 곧 에이전트가 가져갈 거예요.',
  tooSoon: '15분 이내에 실행되었어요. 나중에 다시 시도해 주세요.',
  couldntRun: '실행하지 못했어요. 다시 시도해 주세요.',
  agentPaused: '에이전트가 이 작업에서 일시 중지되어 있어요. 계속하려면 계속을 누르세요.',
  tryRun: '시험 실행',
  tryRunOf: (what: string) => `${what} 시험 실행: 에이전트는 아무것도 변경하지 않고 무엇을 할지 알려 줘요`,
  tried: '시험 실행을 시작했어요. 에이전트가 아무것도 변경하지 않고 무엇을 할지 알려 줄 거예요.',
  cantTry: '지금 시험 실행을 할 수 있는 에이전트가 없어요. 이미 이 작업을 진행 중인 에이전트가 있을 수 있어요.',
  couldntTry: '시험 실행을 시작하지 못했어요. 다시 시도해 주세요.',
  scheduledBy: (name: string) => `예약 실행 · ${name} 님이 설정함`,
  runNowBy: (name: string) => `${name} 님이 지금 실행함`,
  tryRunBy: (name: string) => `${name} 님의 시험 실행`,
  wouldDo: '할 일',
  wouldDoSeen: '이 작업을 볼 수 있는 모든 사람이 읽을 수 있어요.',
  trialGaveWay: '중지됨: 실제 실행으로 대체됨',
  trialUnsupported: '이 CLI는 시험 실행을 할 수 없어요',
  trialNoToken: '시험 실행에 필요한 읽기 전용 권한을 받지 못했어요',
  missed: '건너뜀: 러너가 연결되어 있지 않았어요',
  skipped: '건너뜀',
  /* As Google Calendar says it in Korean: *매주 평일 09:00*, *매일, 08:00부터 2시간마다*. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return '매시간'
      return `${at.days}, ${at.time}부터 ${at.hours}시간마다`
    }
    return `${at.days} ${at.time}`
  },
}
