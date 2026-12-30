import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: '다른 앱',
  ntfyAbout: 'ntfy.sh나 내 서버를 통해 ntfy 앱에서 알림을 받아요.',
  discordAbout: '내 Discord 채널에서 알림을 받아요.',
  setUp: '설정하기',
  topicAddress: '토픽 주소',
  topicWhere:
    'ntfy 앱에서 토픽을 구독하고 주소를 여기에 붙여넣으세요. 추측하기 어려운 이름을 고르세요. 이름을 아는 사람은 누구나 내 알림을 읽을 수 있어요.',
  token: '액세스 토큰(토픽에 필요한 경우)',
  sharedLimit:
    'ntfy.sh는 Tuff가 보낼 수 있는 메시지 수를 제한하고, 여기 있는 모두가 그 한도를 함께 써요. 유료 ntfy.sh 계정의 토큰을 쓰면 나만의 한도가 생겨요.',
  willSend: '기기에서 받는 것과 같은 알림을 받아요. 제목과 무슨 일이 있었는지 한 줄로 보여요. 방해 금지 시간도 적용돼요.',
  channelSees: '그 채널에 있는 사람은 누구나 읽을 수 있어요.',
  sendingTo: (where: string) => `${where}(으)로 보내는 중`,
  lastSent: (when: string) => `마지막 전송 ${when}`,
  nothingYet: '아직 보낸 알림 없음',
  test: '테스트 보내기',
  testSent: '테스트를 보냈어요. 도착했는지 확인하세요.',
  failed: '저장하지 못했어요. 연결을 확인하고 다시 시도하세요.',
  errUnreachable: '서버가 응답하지 않아요.',
  errPrivate: '이 서버는 사설 네트워크에 있어서 Tuff에서 보낼 수 없어요.',
  errNotNtfy: '이 서버는 ntfy처럼 응답하지 않아요. 주소를 확인하세요.',
  errBusy: '서비스에 메시지가 너무 많이 가고 있어요.',
  errMessage: '서비스에서 마지막 알림을 받지 않았어요.',
  errOther: '마지막 알림이 도착하지 않았어요.',
  trying: 'Tuff가 다시 시도할 거예요.',
  endRefused: '중지됨: ntfy에서 토픽이나 토큰을 거부했어요. 다시 설정하세요.',
  endGone: '중지됨: 이 웹훅은 더 이상 없어요. 다시 설정하세요.',
  endUnreachable: '중지됨: 3일 동안 아무것도 도착하지 않았어요. 다시 설정하세요.',
  endSignedOut: '기기에서 로그아웃될 때 꺼졌어요. 다시 설정하세요.',
  endOther: '중지됨. 다시 설정하세요.',
  alsoStops: '다른 기기에서 로그아웃하면 ntfy와 Discord로 알림을 보내는 것도 중지돼요.',
}
