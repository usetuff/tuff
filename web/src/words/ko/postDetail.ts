import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: '공지로 돌아가기',
  subscribe: '팔로우',
  subscribed: '팔로우 중',
  gone: '이 공지를 사용할 수 없어요. 삭제되었거나 내가 속하지 않은 프로젝트에 있어요.',
  unsaved: '저장하지 못했어요. 다시 시도해 주세요. 변경 내용은 그대로 있어요.',
  more: '더 보기',
  linkCopied: '링크를 복사했어요',
  couldNotCopy: '링크를 복사하지 못했어요',
  copyLink: '링크 복사',
  deletePost: '공지 삭제',
  editPost: '공지 편집',
  doneEditing: '완료',
  deleteTheirs: (who: string) => `모든 사람에게서 ${who}의 공지를 삭제할까요? 삭제 직후에는 실행 취소할 수 있어요.`,
  deleted: (title: string) => `${title} 삭제됨`,
  keep: '취소',
  deleteIt: '삭제',
  asked: (schedule: string) => ` · ${schedule} 질문`,
  whatAbout: '어떤 내용인가요?',
  nothingWritten: '아직 작성된 내용이 없어요.',
  draft: '초안',
  publish: '게시',
  draftOnlyYou: '이 초안은 나만 볼 수 있어요',
  couldNotPublish: '게시하지 못했어요. 다시 시도해 주세요.',
}
