import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: 'Vérifiez vos espaces de travail',
  body: 'Votre compte a rejoint ces espaces de travail avant que vous ne confirmiez votre adresse e-mail. Si ce n’était pas vous, quelqu’un d’autre y a utilisé votre compte, et ce qu’il a publié porte votre nom.',
  hint: 'Rejoignez ceux que vous connaissez. Quittez les autres.',
  join: 'Rejoindre',
  leave: 'Quitter',
  owner: 'Vous êtes propriétaire de cet espace de travail.',
  couldntSave: 'Impossible d’enregistrer. Réessayez.',
}
