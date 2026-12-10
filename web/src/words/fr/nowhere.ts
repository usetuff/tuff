import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'Aucun espace de travail',
  body: 'Vous ne faites encore partie d’aucun espace de travail.',
  create: 'Créer un espace de travail',
  cantCreate: 'Demandez à quelqu’un de vous inviter dans son espace de travail.',
  invited: 'Invitations',
  join: 'Rejoindre',
  fromEmail: (host: string) => `Utilisez le lien de l’e-mail · ${host}`,
  joining: 'Connexion…',
  couldntJoin: 'Impossible de rejoindre. Réessayez.',
  signedInAs: (email: string) => `Connecté en tant que ${email}`,
  signOut: 'Se déconnecter',
  deleteAccount: 'Supprimer le compte',
}
