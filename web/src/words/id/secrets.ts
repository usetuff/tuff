import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: 'Ini tampak seperti kunci. Agen dan semua orang di proyek akan melihatnya.',
  inRoom: 'Ini tampak seperti kunci. Agen dan semua orang di obrolan ini akan melihatnya.',
  removeIt: 'Hapus',
  sendAnyway: 'Tetap kirim',
  keepIt: 'Biarkan',
}
