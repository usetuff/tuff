import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Յուրաքանչյուր ցուցակ դառնում է նախագիծ՝ իր առաջադրանքներով, կարգավիճակներով, պիտակներով, ենթաառաջադրանքներով, ստուգաթերթերով և մեկնաբանություններով։',
  key: 'ClickUp-ի API թոքեն',
  where:
    'Ստեղծեք այն ClickUp → Settings → Apps → API Token բաժնում։ Այն օգտագործվում է միայն այս ներմուծման համար և ջնջվում է ավարտից հետո։',
  token: 'API թոքեն',
  findLists: 'Գտնել ցուցակները',
  next: 'Հաջորդը',
  chooseAll: (name: string) => `Ընտրել բոլոր ցուցակները՝ ${name}`,
  tooMany: 'Ընտրեք առավելագույնը հիսուն ցուցակ։',
  pace: 'ClickUp-ի փոքր պլանները թույլ են տալիս ժամում մոտ 2000 առաջադրանք։',
}
