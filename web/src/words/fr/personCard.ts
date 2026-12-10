import type * as en from '../personCard.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

/** `de Sam`, `d’Anne` — French elides before a vowel. */
const of = (name: string) => (/^[aeiouyàâäéèêëîïôöùûü]/i.test(name) ? `d’${name}` : `de ${name}`)

export const PERSON_CARD: Words<typeof en.PERSON_CARD> = {
  about: (name: string) => `À propos ${of(name)}`,
  openTheirPage: 'Ouvrir sa page dans Personnes et agents',
  couldNotLoad: 'Impossible de charger ce profil.',
  removed: 'Ne fait plus partie de cet espace de travail',
  removedSays: 'Ses messages et ses tâches restent en place. Cette personne ne peut plus se connecter à cet espace de travail.',
  localTime: (clock: string) => `${clock} heure locale`,
  message: 'Envoyer un message',
  projectsYouShare: 'Projets en commun',
  nOpen: (n: number) => `${n} ${one(n) ? 'ouverte' : 'ouvertes'}`,
  nOverdue: (n: number) => `${n} en retard`,
  nDone: (n: number) => `${n} ${one(n) ? 'terminée' : 'terminées'} en 30 jours`,
  assignedTo: (self: boolean, name: string, n: number) =>
    `${self ? 'Qui vous sont attribuées' : `Attribuées à ${name}`} · ${n} ${one(n) ? 'ouverte' : 'ouvertes'}`,
}
