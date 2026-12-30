import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: '웹훅 주소',
  where: 'Discord에서 채널 설정을 열고 연동 → 웹후크로 가서 웹후크 주소를 복사하세요.',
  willPost:
    '이 프로젝트의 새 작업, 완료된 작업, 댓글, 공지가 그 채널에 게시돼요. 채널에 있는 사람은 Tuff를 쓰지 않아도 누구나 읽을 수 있어요.',
  post: 'Discord에 게시',
  posting: (name: string, who: string) => `‘${name}’ 웹훅으로 게시 중 · 설정: ${who}`,
  stopped: '중지됨: Tuff가 더 이상 이 채널에 게시할 수 없어요. 웹훅 주소를 다시 붙여 넣으세요.',
  stop: '게시 중지',
  noChannel: '채널 없음',
  ownerSets: '워크스페이스 소유자가 설정할 수 있어요.',
}
