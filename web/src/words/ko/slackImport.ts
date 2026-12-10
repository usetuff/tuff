import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'

/* Slack's own screens, as Slack names them in Korean. */
export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: '이 내보내기 파일에는 채널이 없어요.',
  notAnExport: '이 파일을 Slack 내보내기로 읽지 못했어요. Slack의 데이터 가져오기 및 내보내기에서 받은 .zip 파일을 사용하세요.',
  stopped: '가져오기가 중간에 멈췄어요. 이미 들어온 메시지는 유지되지만 나머지는 여기에 추가할 수 없어요.',
  attachedInSlack: (name: string) => `Slack에 첨부된 파일: ${name}`,
  importFromSlack: 'Slack에서 가져오기',
  howTo: 'Slack에서 내보내는 방법',
  progress: (done: number, of: number, what: 'files' | 'messages') => `${what === 'files' ? '파일' : '메시지'} ${of}개 중 ${done}개`,
  brings: '스레드, 이름, 시간, 파일을 가져와요.',
  import: '가져오기',
  days: (n: number) => `${n}일`,
  gotIt: '확인',
  freePlan:
    '일반 내보내기에는 공개 채널만 포함돼요. 비공개 채널과 다이렉트 메시지를 내보내려면 Slack 유료 플랜과 모든 대화 내보내기에 대한 Slack의 승인이 필요해요. Slack 무료 플랜에서는 최근 90일간의 메시지와 파일만 내보낼 수 있어요.',
  step1: '워크스페이스 설정 열기',
  step1Said:
    '컴퓨터의 Slack에서 사이드바의 관리자를 클릭한 다음 워크스페이스 설정을 클릭하세요. Slack 워크스페이스의 소유자와 관리자만 할 수 있어요.',
  home: '홈',
  dms: 'DM',
  admin: '관리자',
  manageMembers: '멤버 관리',
  workspaceSettings: '워크스페이스 설정',
  billing: '결제',
  step2: '보안 → 데이터 가져오기 및 내보내기',
  step2Said: '브라우저에서 워크스페이스 설정이 열려요. 보안 탭을 열고 데이터 가져오기 및 내보내기를 클릭하세요.',
  settings: '설정',
  security: '보안',
  permissions: '권한',
  authentication: '인증',
  importExport: '데이터 가져오기 및 내보내기',
  step3: '기간을 선택하고 내보내기 시작 클릭',
  step3Said:
    '내보내기 탭에서 기간을 선택하거나 전체 기록을 그대로 두고 내보내기 시작을 클릭하세요. Slack이 백그라운드에서 파일을 만들어요.',
  export: '내보내기',
  dateRange: '내보내기 기간: 전체 기록 ▾',
  startExport: '내보내기 시작',
  step4: '.zip 파일 다운로드',
  step4Said: '준비되면 Slack이 이메일을 보내요. 이메일의 링크를 열고 다운로드 준비 완료를 클릭해 .zip 파일을 저장하세요.',
  exportReady: '✉ Slack 내보내기가 준비되었어요',
  workspaceExport: '워크스페이스 내보내기 · .zip',
  readyForDownload: '다운로드 준비 완료',
  step5: '여기에서 가져오기',
  step5Said: '여기로 돌아와 Slack에서 가져오기를 클릭하고 .zip 파일을 선택한 다음 채널을 고르고 가져오기를 클릭하세요.',
  exampleChannel: '◉ #general · 120일',
}
