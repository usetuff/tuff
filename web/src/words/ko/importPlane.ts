import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: '프로젝트마다 작업 항목과 그 번호, 상태, 라벨, 사이클, 모듈, 댓글, 첨부 파일을 함께 가져와요.',
  key: 'Plane 워크스페이스와 API 키',
  where: 'Plane → Profile settings → Personal access tokens에서 키를 만드세요. 이번 가져오기에만 쓰이고 끝나면 삭제돼요.',
  workspace: 'Plane 워크스페이스',
  apiKey: 'API 키',
  next: '다음',
  items: (n: number) => `작업 항목 ${n}개`,
}
