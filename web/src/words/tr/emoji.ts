import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Emoji ara',
  recent: 'Son kullanılanlar',
  people: 'İfadeler ve insanlar',
  nature: 'Hayvanlar ve doğa',
  food: 'Yiyecek ve içecek',
  activities: 'Aktiviteler',
  travel: 'Seyahat ve yerler',
  objects: 'Nesneler',
  symbols: 'Semboller',
  flags: 'Bayraklar',
  skinTone: 'Ten rengi',
  tones: ['Varsayılan', 'Açık', 'Orta açık', 'Orta', 'Orta koyu', 'Koyu'],
  noneFound: (q: string) => `“${q}” için emoji yok`,
  pickOne: 'Bir emoji seçin',
}
