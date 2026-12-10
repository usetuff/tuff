import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Pesquisar emoji',
  recent: 'Usados recentemente',
  people: 'Smileys e pessoas',
  nature: 'Animais e natureza',
  food: 'Comidas e bebidas',
  activities: 'Atividades',
  travel: 'Viagens e lugares',
  objects: 'Objetos',
  symbols: 'Símbolos',
  flags: 'Bandeiras',
  skinTone: 'Tom de pele',
  tones: ['Padrão', 'Claro', 'Médio-claro', 'Médio', 'Médio-escuro', 'Escuro'],
  noneFound: (q: string) => `Nenhum emoji para “${q}”`,
  pickOne: 'Escolha um emoji',
}
