import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: '搜尋表情符號',
  recent: '最近使用',
  people: '表情與人物',
  nature: '動物與自然',
  food: '食物與飲料',
  activities: '活動',
  travel: '旅遊與地點',
  objects: '物品',
  symbols: '符號',
  flags: '旗幟',
  skinTone: '膚色',
  tones: ['預設', '淺色', '中淺色', '中等', '中深色', '深色'],
  noneFound: (q: string) => `沒有符合「${q}」的表情符號`,
  pickOne: '選擇表情符號',
}
