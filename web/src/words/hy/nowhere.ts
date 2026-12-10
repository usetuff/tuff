import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'Աշխատանքային տարածքներ չկան',
  body: 'Դուք դեռ ոչ մի աշխատանքային տարածքում չեք։',
  create: 'Ստեղծել աշխատանքային տարածք',
  cantCreate: 'Խնդրեք որևէ մեկին Ձեզ հրավիրել իր աշխատանքային տարածք։',
  invited: 'Հրավերներ',
  join: 'Միանալ',
  fromEmail: (host: string) => `Օգտագործեք նամակի հղումը · ${host}`,
  joining: 'Միանում եք…',
  couldntJoin: 'Չհաջողվեց միանալ։ Նորից փորձեք։',
  signedInAs: (email: string) => `Մուտք եք գործել որպես ${email}`,
  signOut: 'Դուրս գալ',
  deleteAccount: 'Ջնջել հաշիվը',
}
