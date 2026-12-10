import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Յուրաքանչյուր նախագիծ գալիս է իր աշխատանքային տարրերով և դրանց համարներով, կարգավիճակներով, պիտակներով, ցիկլերով, մոդուլներով, մեկնաբանություններով և կցորդներով։',
  key: 'Plane-ի աշխատանքային տարածք և API բանալի',
  where:
    'Ստեղծեք բանալի Plane → Profile settings → Personal access tokens բաժնում։ Այն օգտագործվում է միայն այս ներմուծման համար և ջնջվում է ավարտից հետո։',
  workspace: 'Plane-ի աշխատանքային տարածք',
  apiKey: 'API բանալի',
  next: 'Հաջորդը',
  items: (n: number) => `${n} աշխատանքային տարր`,
}
