import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: '搜索表情',
  recent: '最近使用',
  people: '笑脸与人物',
  nature: '动物与自然',
  food: '食物与饮料',
  activities: '活动',
  travel: '旅行与地点',
  objects: '物品',
  symbols: '符号',
  flags: '旗帜',
  skinTone: '肤色',
  tones: ['默认', '浅色', '中浅色', '中等', '中深色', '深色'],
  noneFound: (q: string) => `没有与“${q}”匹配的表情`,
  pickOne: '选择表情',
}
