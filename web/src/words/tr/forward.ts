import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'İlet',
  head: 'Mesajı ilet',
  find: 'Kanal veya kişi',
  channels: 'Kanallar',
  people: 'Kişiler',
  nothing: 'Bu adda bir şey ya da kimse yok.',
  note: 'Not ekle',
  closed: 'Bu mesaj özel bir konuşmadan.',
  oneWillRead: (who: string) => `${who} bu mesajı okuyabilecek ve dosyalarını açabilecek.`,
  oneWillReadOnly: (who: string) => `${who} bu mesajı okuyabilecek.`,
  everyoneWillRead: (where: string) => `${where} içindeki herkes bu mesajı okuyabilecek ve dosyalarını açabilecek.`,
  everyoneWillReadOnly: (where: string) => `${where} içindeki herkes bu mesajı okuyabilecek.`,
  sent: (where: string) => `İletildi: ${where}`,
  forwarded: 'İletildi',
  from: (where: string) => `Kaynak: ${where}`,
  fromDirect: 'Bir doğrudan mesajdan',
  full: 'Çalışma alanında yer kalmadığı için dosyalar gönderilemiyor.',
  failed: 'Mesaj iletilemedi. Yeniden deneyin.',
}
