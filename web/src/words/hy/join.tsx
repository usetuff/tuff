import type { ReactNode } from 'react'
import type * as en from '../join.js'
import type { Words } from '../../data/words.js'

export const JOIN: Words<typeof en.JOIN> = {
  docTitle: 'Միանալ — Tuff',
  docTitleIn: (workspace: string) => `Միանալ — ${workspace}`,
  couldntJoin: 'Չհաջողվեց միանալ։ Նորից փորձեք։',
  enterAll: 'Մուտքագրեք Ձեր անունը, էլ. հասցեն և գաղտնաբառը։',
  codeMismatch: 'Այդ կոդը չի համապատասխանում։',
  confirmFirst: 'Նախ հաստատեք Ձեր էլ. հասցեն։ Բացեք մեր ուղարկած հղումը՝ գաղտնաբառ ընտրելու համար, ապա միացեք։',
  confirmFirstNoMail:
    'Ձեր էլ. հասցեն հաստատված չէ, իսկ այս սերվերը դեռ չի կարող նամակներ ուղարկել։ Խնդրեք սերվերի սեփականատիրոջը կարգավորել էլ. փոստը կամ նորից հրավիրել Ձեզ։',
  noLonger: 'Այս հղումն այլևս վավեր չէ',
  noLongerBody: 'Այն արդեն օգտագործվել է, ժամկետն անցել է, կամ այն չեղարկվել է։ Խնդրեք նորը Ձեզ հրավիրած մարդուց։',
  theWorkspace: 'աշխատանքային տարածքը',
  alreadyIn: (where: string) => `Դուք արդեն այստեղ եք՝ ${where}`,
  signedInAnd: (name: string, where: string) => `Մուտք եք գործել որպես ${name}, և «${where}» աշխատանքային տարածքն արդեն Ձերն է։`,
  open: (where: string) => `Բացել՝ ${where}`,
  join: (where: string) => `Միանալ՝ ${where}`,
  signedInAs: (name: string, email: string) => `Մուտք եք գործել որպես ${name} (${email})։`,
  sentTo: (email: string) => `Այս հրավերն ուղարկվել է ${email} հասցեին։`,
  joining: 'Միանում եք…',
  anotherAccount: 'Օգտագործել այլ հաշիվ',
  byEmail: 'Մուտքագրեք Ձեր էլ. հասցեն։ Մենք Ձեզ կուղարկենք միանալու հղում։',
  sendLink: 'Ուղարկել հղումը',
  enterEmail: 'Մուտքագրեք Ձեր էլ. հասցեն։',
  sentToOpen: (email: ReactNode) => <>Մենք հղում ուղարկեցինք {email} հասցեին։ Բացեք այն՝ միանալու համար։</>,
  linkLasts: 'Չե՞ք գտնում։ Ստուգեք սպամի պանակը կամ ուղարկեք ևս մեկը։',
  signInJoin: 'Մուտք գործել և միանալ',
  enterBoth: 'Մուտքագրեք Ձեր էլ. հասցեն և գաղտնաբառը։',
  linkInstead: 'Ստանալ հղում էլ. փոստով',
  notSignedIn: 'Այդ էլ. հասցեով և գաղտնաբառով չհաջողվեց մուտք գործել։ Միացեք մեր ուղարկած հղումով կամ նորից փորձեք։',
  newOrNot: 'Առաջին անգա՞մ եք Tuff-ում։ Ընտրեք գաղտնաբառ։ Արդեն ունե՞ք հաշիվ։ Օգտագործեք դրա էլ. հասցեն և գաղտնաբառը։',
  yourName: 'Ձեր անունը',
  email: 'Էլ. հասցե',
  code: 'Կոդ Ձեր հավելվածից կամ պահուստային կոդ',
  joinButton: 'Միանալ',
}
