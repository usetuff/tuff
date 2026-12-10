import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { LOCALE, one } from './grammar.js'

const count = (n: number) => n.toLocaleString(LOCALE)

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Export d’un tableau Trello',
  where:
    'Dans Trello, ouvrez le menu du tableau → Partager → Exporter en JSON, puis choisissez le fichier ici. Il est lu dans ce navigateur.',
  choose: 'Choisir le fichier',
  reading: 'Lecture…',
  notBoard: 'Ce n’est pas un export de tableau Trello.',
  tooBig: 'Ce fichier dépasse 200 Mo.',
  tooMany: 'Ce tableau compte plus de 20 000 cartes.',
  board: (cards: number, comments: number) =>
    `${count(cards)} ${one(cards) ? 'carte' : 'cartes'}, ${count(comments)} ${one(comments) ? 'commentaire' : 'commentaires'}`,
  archived: 'Importer les cartes archivées',
  archivedHint: (n: number) => `${count(n)} ${one(n) ? 'carte archivée va' : 'cartes archivées vont'} dans une liste nommée Archived.`,
  loses:
    'Les fichiers téléversés sont nommés avec un lien vers la carte. Les commentaires antérieurs aux 1 000 dernières actions restent dans Trello.',
  hint: 'Le tableau devient un projet, avec ses listes, ses cartes et leurs numéros, étiquettes, dates, checklists et commentaires.',
  sending: (n: number, of: number) => `Importation… ${count(n)} sur ${count(of)}`,
  keepOpen: 'Gardez cette page ouverte jusqu’à la fin.',
}
