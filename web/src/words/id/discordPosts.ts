import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Alamat webhook',
  where: 'Di Discord, buka pengaturan saluran, lalu Integrasi → Webhook, dan salin alamat webhook.',
  willPost:
    'Tugas baru, tugas yang selesai, komentar, dan pengumuman di proyek ini akan diposting di saluran itu. Siapa pun di sana dapat membacanya, meskipun mereka tidak ada di Tuff.',
  post: 'Posting ke Discord',
  posting: (name: string, who: string) => `Memposting lewat webhook “${name}”, diatur oleh ${who}.`,
  stopped: 'Berhenti: Tuff tidak dapat lagi memposting di saluran ini. Tempel lagi alamat webhook.',
  stop: 'Berhenti memposting',
  noChannel: 'Tidak ada saluran',
  ownerSets: 'Pemilik ruang kerja dapat mengaturnya.',
}
