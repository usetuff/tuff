import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Kembali ke Pengumuman',
  subscribe: 'Ikuti',
  subscribed: 'Mengikuti',
  gone: 'Pengumuman ini tidak tersedia. Mungkin sudah dihapus, atau ada di proyek yang tidak Anda ikuti.',
  unsaved: 'Tidak dapat menyimpan. Coba lagi — perubahan Anda masih ada di sini.',
  more: 'Lainnya',
  linkCopied: 'Tautan disalin',
  couldNotCopy: 'Tidak dapat menyalin tautan',
  copyLink: 'Salin tautan',
  deletePost: 'Hapus pengumuman',
  editPost: 'Edit pengumuman',
  doneEditing: 'Selesai',
  deleteTheirs: (who: string) => `Hapus pengumuman ${who} untuk semua orang? Anda dapat mengurungkannya sesaat setelahnya.`,
  deleted: (title: string) => `${title} dihapus`,
  keep: 'Batal',
  deleteIt: 'Hapus',
  asked: (schedule: string) => ` · ditanyakan ${schedule}`,
  whatAbout: 'Tentang apa?',
  nothingWritten: 'Belum ada yang ditulis.',
  draft: 'Draf',
  publish: 'Terbitkan',
  draftOnlyYou: 'Hanya Anda yang dapat melihat draf ini',
  couldNotPublish: 'Tidak dapat menerbitkan. Coba lagi.',
}
