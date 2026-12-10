import type * as en from '../nowhere.js'
import type { Words } from '../../data/words.js'

export const NOWHERE: Words<typeof en.NOWHERE> = {
  title: 'Çalışma alanı yok',
  body: 'Henüz hiçbir çalışma alanında değilsiniz.',
  create: 'Çalışma alanı oluştur',
  cantCreate: 'Birinden sizi kendi çalışma alanına davet etmesini isteyin.',
  invited: 'Davetler',
  join: 'Katıl',
  fromEmail: (host: string) => `E-postadaki bağlantıyı kullanın · ${host}`,
  joining: 'Katılınıyor…',
  couldntJoin: 'Katılınamadı. Tekrar deneyin.',
  signedInAs: (email: string) => `Giriş yapılan hesap: ${email}`,
  signOut: 'Çıkış yap',
  deleteAccount: 'Hesabı sil',
}
