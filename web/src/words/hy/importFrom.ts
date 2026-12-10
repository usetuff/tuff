import type * as en from '../importFrom.js'
import type { Words } from '../../data/words.js'
import { andList, count } from './grammar.js'

export const IMPORT_FROM: Words<typeof en.IMPORT_FROM> = {
  head: 'Ներմուծել',
  linearHint:
    'Յուրաքանչյուր թիմ դառնում է նախագիծ՝ իր issue-ներով, համարներով, կարգավիճակներով, պիտակներով, սպրինտներով և մեկնաբանություններով։',
  jiraHint:
    'Յուրաքանչյուր նախագիծ գալիս է իր issue-ներով և դրանց համարներով, կարգավիճակներով, epic-ներով, ենթաառաջադրանքներով, սպրինտներով, մեկնաբանություններով և կցորդներով։',
  asanaHint:
    'Յուրաքանչյուր նախագիծ գալիս է իր բաժիններով, առաջադրանքներով, ենթաառաջադրանքներով, պիտակներով, մեկնաբանություններով և կցորդներով։',
  linearKey: 'Linear-ի API բանալի',
  linearWhere:
    'Ստեղծեք այն Linear → Settings → Security & access բաժնում։ Այն օգտագործվում է միայն այս ներմուծման համար և ջնջվում է ավարտից հետո։',
  jiraKey: 'Jira-ի կայք, էլ. հասցե և API թոքեն',
  jiraWhere:
    'Ստեղծեք թոքեն id.atlassian.com → Security → API tokens բաժնում։ Այն օգտագործվում է միայն այս ներմուծման համար և ջնջվում է ավարտից հետո։',
  jiraSite: 'Jira-ի կայք',
  jiraEmail: 'Էլ. հասցե',
  jiraToken: 'API թոքեն',
  asanaKey: 'Asana-ի անձնական մուտքի թոքեն',
  asanaWhere:
    'Ստեղծեք այն Asana → My settings → Apps → Developer apps բաժնում։ Այն օգտագործվում է միայն այս ներմուծման համար և ջնջվում է ավարտից հետո։',
  makeKey: 'Ստեղծել բանալի',
  makeToken: 'Ստեղծել թոքեն',
  howToKey: 'Ինչպես ստեղծել բանալի',
  findTeams: 'Գտնել թիմերը',
  findProjects: 'Գտնել նախագծերը',
  issues: (n: number) => `${n} issue`,
  tasks: (n: number) => `${n} առաջադրանք`,
  start: 'Ներմուծել',
  running: 'Ներմուծվում է…',
  brought: (n: number) => `${n} ներմուծված`,
  done: 'Պատրաստ է',
  failed: 'Կանգնեցված',
  stop: 'Կանգնեցնել ներմուծումը',
  source: 'Ներմուծել՝',
  attachments: 'Ներմուծել կցորդները',
  attachmentsHint: 'Առանց դրանց ավելի արագ է։ Ֆայլերը միայն կանվանվեն։',
  goOn: 'Շարունակել',
  goOnHint: 'Մուտքագրեք բանալին նորից՝ շարունակելու այնտեղից, որտեղ կանգ է առել։',
  paused: 'Դադարեցված է․ ընտրեք նույն ֆայլը՝ շարունակելու համար։',
  whosWho: 'Ով ով է',
  whosWhoHint:
    'Ընտրեք, թե ով է յուրաքանչյուր մարդն այստեղ։ Նրա առաջադրանքները կնշանակվեն այդ մարդուն։ Աշխատանքային տարածքում ոչ ոք չի ավելացվի։',
  nobody: 'Ոչ ոք․ պահել անունը',
  whoIs: (name: string) => `Ով է այստեղ՝ ${name}`,
  broughtAll: (parts: string[]) => `Ներմուծումն ավարտված է՝ ${andList(parts)}։`,
  nTasks: (n: number) => `${count(n)} առաջադրանք`,
  nComments: (n: number) => `${count(n)} մեկնաբանություն`,
  nFiles: (n: number) => `${count(n)} ֆայլ`,
  nDocuments: (n: number) => `${count(n)} փաստաթուղթ`,
  nFolders: (n: number) => `${count(n)} թղթապանակ`,
  leftBehind: 'Չի ներմուծվել՝',
  filesBig: (n: number) => `${count(n)} ֆայլ՝ 10 ՄԲ-ից մեծ`,
  filesWithheld: (n: number, from: string) => `${count(n)} ֆայլ, որոնք ${from}-ից չստացվեցին`,
  filesNamed: (n: number) => `${count(n)} ֆայլ՝ միայն անվանված, չներմուծված`,
  commentsCapped: (n: number) => `${count(n)} մեկնաբանություն՝ առաջադրանքի սահմանից ավելի`,
  commentsOlder: (from: string) => `ավելի հին մեկնաբանություններ, որոնք ${from}-ի արտահանման մեջ չկան`,
  flattened: (n: number) => `${count(n)} էջ՝ չորս թղթապանակից ավելի խորը, դրված չորրորդում`,
  named: (n: number) => `${count(n)} առաջադրանք, որտեղ մարդիկ մնում են որպես անուններ`,
  numbersTaken: (numbers: string) => `առաջադրանքներ, որոնց համարն այստեղ արդեն այլ առաջադրանք ուներ (${numbers})`,
  partsLeft: (n: number) => `${count(n)} ենթաառաջադրանք, որոնց մայր առաջադրանքը չհասավ`,
  itemsPartial: (n: number, from: string) => `${count(n)} առաջադրանք, որոնց մեկնաբանությունները կամ ֆայլերը ${from}-ից չստացվեցին`,
  someoneElses: 'Սկսել է ուրիշը',
  goOnFile: 'Ընտրեք նույն ֆայլը՝ շարունակելու համար։',
  several: (from: string) => `Մեկ առաջադրանքում կարող են լինել մի քանի մարդ, ինչպես ${from}-ում։`,
}
