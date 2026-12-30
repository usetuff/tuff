import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: '전달',
  head: '메시지 전달',
  find: '채널 또는 사람',
  channels: '채널',
  people: '사람',
  nothing: '그 이름으로 찾은 것이 없어요.',
  note: '메모 추가',
  closed: '이 메시지는 비공개 대화에서 온 거예요.',
  oneWillRead: (who: string) => `${who}님이 이 메시지를 읽고 파일을 열 수 있게 돼요.`,
  oneWillReadOnly: (who: string) => `${who}님이 이 메시지를 읽을 수 있게 돼요.`,
  everyoneWillRead: (where: string) => `${where}의 모든 사람이 이 메시지를 읽고 파일을 열 수 있게 돼요.`,
  everyoneWillReadOnly: (where: string) => `${where}의 모든 사람이 이 메시지를 읽을 수 있게 돼요.`,
  sent: (where: string) => `${where}에 전달했어요`,
  forwarded: '전달됨',
  from: (where: string) => `${where}에서`,
  fromDirect: '다이렉트 메시지에서',
  full: '워크스페이스 저장 공간이 부족해서 파일을 보낼 수 없어요.',
  failed: '메시지를 전달하지 못했어요. 다시 시도하세요.',
}
