import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Rechercher dans l’activité',
  all: 'Tout',
  noneMatch: (words: string) => `Aucune activité ne correspond à « ${words} ».`,
  noneIn: (tab: string) => `Aucune activité dans ${tab} pour l’instant.`,
  emptyBody: 'Tout ce qui se passe dans ce projet apparaît ici, avec qui l’a fait et quand.',
  showMore: 'Afficher plus',
}
