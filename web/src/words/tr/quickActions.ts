import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Hızlı eylemler',
  on: (handle: string) => `Hızlı eylemler · ${handle}`,
  mine: 'Sizinkiler',
  projects: 'Projeninkiler',
  none: 'Sık gönderdiğiniz bir isteği kaydedin: “Bunu incele” ya da “Testleri yaz” gibi.',
  add: 'Yeni hızlı eylem',
  edit: (name: string) => `Düzenle: ${name}`,
  name: 'Ad',
  text: 'Ne istensin',
  agent: 'Ajan',
  noAgent: 'Ajan yok',
  shared: 'Projedeki herkes için',
  send: 'Yorum olarak gönder',
  sent: 'Gönderildi',
  agentGone: 'Ajanı bu projede değil.',
  tooMany: 'En fazla 20 tane saklayabilirsiniz. Önce birini silin.',
  failed: 'Olmadı. Yeniden deneyin.',
}
