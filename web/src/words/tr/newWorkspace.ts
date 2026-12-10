import type * as en from '../newWorkspace.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const NEW_WORKSPACE: Words<typeof en.NEW_WORKSPACE> = {
  addressTaken: 'Bu adres az önce alındı.',
  couldntCreate: 'Çalışma alanı oluşturulamadı. Tekrar deneyin.',
  onlyOwners: 'Çalışma alanlarını yalnızca bu sunucunun sahipleri oluşturabilir.',
  newWorkspace: 'Yeni çalışma alanı',
  creating: 'Oluşturuluyor…',
  create: 'Çalışma alanı oluştur',
  name: 'Ad',
  address: 'Adres',
  icon: 'Simge',
  removePicture: 'Resmi kaldır',
  symbol: 'Sembol',
  firstLetter: 'İlk harf',
  colour: 'Renk',
  uploadPicture: 'Resim yükle',
  available: 'Kullanılabilir',
  shape: '3 ile 40 arasında harf, rakam ve kısa çizgi kullanın.',
  taken: 'Alınmış.',
  isAvailable: (slug: string) => `${slug} kullanılabilir`,
  goToWorkspace: 'Çalışma alanına git',
  skip: 'Atla',
  sending: 'Gönderiliyor…',
  sendMany: (n: number) => `${count(n)} davet gönder`,
  sendOne: 'Davet gönder',
  isReady: (name: string) => `${name} hazır. Kimi davet etmek istiyorsunuz?`,
  peopleHint: 'Her adrese 7 gün geçerli bir e-posta daveti gider.',
  notSentOne: 'Bu davet gönderilmedi.',
  notSentMany: (n: number) => `${count(n)} davet gönderilmedi.`,
}
