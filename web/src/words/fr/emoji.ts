import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Rechercher un emoji',
  recent: 'Utilisés récemment',
  people: 'Smileys et personnes',
  nature: 'Animaux et nature',
  food: 'Nourriture et boissons',
  activities: 'Activités',
  travel: 'Voyages et lieux',
  objects: 'Objets',
  symbols: 'Symboles',
  flags: 'Drapeaux',
  skinTone: 'Teint',
  tones: ['Par défaut', 'Clair', 'Moyennement clair', 'Moyen', 'Moyennement foncé', 'Foncé'],
  noneFound: (q: string) => `Aucun emoji pour « ${q} »`,
  pickOne: 'Choisissez un emoji',
}
