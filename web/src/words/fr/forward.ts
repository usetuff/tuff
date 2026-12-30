import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Transférer',
  head: 'Transférer le message',
  find: 'Canal ou personne',
  channels: 'Canaux',
  people: 'Personnes',
  nothing: 'Rien ni personne à ce nom.',
  note: 'Ajouter une note',
  closed: 'Ce message vient d’une conversation privée.',
  oneWillRead: (who: string) => `${who} pourra lire ce message et ouvrir ses fichiers.`,
  oneWillReadOnly: (who: string) => `${who} pourra lire ce message.`,
  everyoneWillRead: (where: string) => `Tout le monde dans ${where} pourra lire ce message et ouvrir ses fichiers.`,
  everyoneWillReadOnly: (where: string) => `Tout le monde dans ${where} pourra lire ce message.`,
  sent: (where: string) => `Transféré à ${where}`,
  forwarded: 'Transféré',
  from: (where: string) => `De ${where}`,
  fromDirect: 'D’un message direct',
  full: 'L’espace de travail n’a plus de stockage : les fichiers ne peuvent pas être envoyés.',
  failed: 'Impossible de transférer ce message. Réessayez.',
}
