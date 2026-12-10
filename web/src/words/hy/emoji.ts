import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Որոնել էմոջի',
  recent: 'Վերջերս օգտագործված',
  people: 'Սմայլիկներ և մարդիկ',
  nature: 'Կենդանիներ և բնություն',
  food: 'Սնունդ և խմիչք',
  activities: 'Զբաղմունքներ',
  travel: 'Ճամփորդություն և վայրեր',
  objects: 'Առարկաներ',
  symbols: 'Նշաններ',
  flags: 'Դրոշներ',
  skinTone: 'Մաշկի գույն',
  tones: ['Ըստ կանխադրվածի', 'Բաց', 'Միջին բաց', 'Միջին', 'Միջին մուգ', 'Մուգ'],
  noneFound: (q: string) => `«${q}» հարցմամբ էմոջիներ չկան`,
  pickOne: 'Ընտրեք էմոջի',
}
