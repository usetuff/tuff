import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Duyurulara dön',
  subscribe: 'Takip et',
  subscribed: 'Takip ediliyor',
  gone: 'Bu duyuru kullanılamıyor. Silinmiş olabilir veya üyesi olmadığınız bir projede olabilir.',
  unsaved: 'Kaydedilemedi. Tekrar deneyin; değişiklikleriniz hâlâ burada.',
  more: 'Diğer',
  linkCopied: 'Bağlantı kopyalandı',
  couldNotCopy: 'Bağlantı kopyalanamadı',
  copyLink: 'Bağlantıyı kopyala',
  deletePost: 'Duyuruyu sil',
  editPost: 'Duyuruyu düzenle',
  doneEditing: 'Bitti',
  deleteTheirs: (who: string) => `Bu duyuru herkes için silinsin mi? Yazan: ${who}. Hemen ardından geri alabilirsiniz.`,
  deleted: (title: string) => `Silindi: ${title}`,
  keep: 'İptal',
  deleteIt: 'Sil',
  asked: (schedule: string) => ` · soruluyor: ${schedule}`,
  whatAbout: 'Konusu ne?',
  nothingWritten: 'Henüz bir şey yazılmadı.',
  draft: 'Taslak',
  publish: 'Yayınla',
  draftOnlyYou: 'Bu taslağı yalnızca siz görebilirsiniz',
  couldNotPublish: 'Yayınlanamadı. Tekrar deneyin.',
}
