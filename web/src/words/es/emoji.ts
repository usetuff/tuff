import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Buscar emoji',
  recent: 'Usados recientemente',
  people: 'Emoticonos y personas',
  nature: 'Animales y naturaleza',
  food: 'Comida y bebida',
  activities: 'Actividades',
  travel: 'Viajes y lugares',
  objects: 'Objetos',
  symbols: 'Símbolos',
  flags: 'Banderas',
  skinTone: 'Tono de piel',
  tones: ['Predeterminado', 'Claro', 'Medio claro', 'Medio', 'Medio oscuro', 'Oscuro'],
  noneFound: (q: string) => `No hay emojis para “${q}”`,
  pickOne: 'Elige un emoji',
}
