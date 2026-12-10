import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: '이모지 검색',
  recent: '최근 사용',
  people: '스마일리 및 사람',
  nature: '동물 및 자연',
  food: '음식 및 음료',
  activities: '활동',
  travel: '여행 및 장소',
  objects: '사물',
  symbols: '기호',
  flags: '깃발',
  skinTone: '피부색',
  tones: ['기본', '밝은 피부색', '중간 밝은 피부색', '중간 피부색', '중간 어두운 피부색', '어두운 피부색'],
  noneFound: (q: string) => `“${q}”에 맞는 이모지가 없어요`,
  pickOne: '이모지 선택',
}
