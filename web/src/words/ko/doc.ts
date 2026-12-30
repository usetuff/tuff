import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'

export const DOC: Words<typeof en.DOC> = {
  previous: '이전',
  next: '다음',
  markUp: '그리기',
  arrow: '화살표',
  box: '상자',
  pen: '펜',
  addToReply: '답글에 추가',
  markFailed: '이미지를 준비하지 못했습니다. 다시 시도하세요.',
  gone: (name: string) => `${name} — 더 이상 사용할 수 없음`,
  privatePicture: '사진을 볼 수 없음',
  offline: (name: string) => `${name} — 오프라인에서 사용할 수 없음`,
  downloadName: (name: string) => `${name} 다운로드`,
  download: '다운로드',
  file: '파일',
  couldNotShow: '표시하지 못했어요.',
  attachments: (n: number) => `첨부 파일 ${n}개`,
  downloadAll: '모두 다운로드',
  open: '열기',
}
