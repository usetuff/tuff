import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Chaque liste devient un projet, avec ses tâches, statuts, tags, sous-tâches, checklists et commentaires.',
  key: 'Jeton d’API ClickUp',
  where: 'Créez-en un dans ClickUp → Settings → Apps → API Token. Il ne sert qu’à cette importation et est supprimé à la fin.',
  token: 'Jeton d’API',
  findLists: 'Trouver les listes',
  next: 'Suivant',
  chooseAll: (name: string) => `Choisir toutes les listes de ${name}`,
  tooMany: 'Choisissez cinquante listes au plus.',
  pace: 'Les petites offres de ClickUp permettent environ 2 000 tâches par heure.',
}
