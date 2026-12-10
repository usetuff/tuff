import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Trello 보드 내보내기 파일',
  where: 'Trello에서 보드 메뉴 → 공유 → JSON으로 내보내기를 연 다음, 여기서 파일을 선택하세요. 파일은 이 브라우저에서 읽어요.',
  choose: '파일 선택',
  reading: '읽는 중…',
  notBoard: 'Trello 보드 내보내기 파일이 아니에요.',
  tooBig: '파일이 200MB를 넘어요.',
  tooMany: '카드가 20,000개를 넘는 보드예요.',
  board: (cards: number, comments: number) => `카드 ${count(cards)}개, 댓글 ${count(comments)}개`,
  archived: '보관된 카드 가져오기',
  archivedHint: (n: number) => `보관된 카드 ${count(n)}개는 Archived라는 목록에 들어가요.`,
  loses: '업로드된 파일은 카드 링크와 함께 이름만 남아요. Trello의 최근 활동 1,000개보다 오래된 댓글은 Trello에 남아요.',
  hint: '보드가 프로젝트가 되고, 목록, 카드와 그 번호, 라벨, 날짜, 체크리스트, 댓글을 함께 가져와요.',
  sending: (n: number, of: number) => `가져오는 중… ${count(of)}개 중 ${count(n)}개`,
  keepOpen: '끝날 때까지 이 페이지를 열어 두세요.',
}
