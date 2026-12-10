import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Cerca emoji',
  recent: 'Usate di recente',
  people: 'Faccine e persone',
  nature: 'Animali e natura',
  food: 'Cibo e bevande',
  activities: 'Attività',
  travel: 'Viaggi e luoghi',
  objects: 'Oggetti',
  symbols: 'Simboli',
  flags: 'Bandiere',
  skinTone: 'Tonalità della pelle',
  tones: ['Predefinita', 'Chiara', 'Medio-chiara', 'Media', 'Medio-scura', 'Scura'],
  noneFound: (q: string) => `Nessuna emoji per “${q}”`,
  pickOne: 'Scegli un’emoji',
}
