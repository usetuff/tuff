import type * as en from '../sidebar.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const SIDEBAR: Words<typeof en.SIDEBAR> = {
  direct: 'Doğrudan mesajlar',
  chat: 'Sohbetler',
  moreProjects: (n: number) => `${count(n)} proje daha`,
  moreChats: (n: number) => `${count(n)} sohbet daha`,
  showInList: 'Listede göster',
  hide: 'Gizle',
  hidden: 'Gizli',
  leaveChannel: 'Kanaldan ayrıl',
  leaveName: (room: string) => `#${room} kanalından ayrılmak istiyor musunuz?`,
  leaveChosen: (room: string) => `#${room} kanalını artık görmeyeceksiniz. Kanaldaki biri sizi yeniden ekleyebilir.`,
  leaveOpen: (room: string) =>
    `#${room} kanalı projedeki herkese açık kalır. Diğer sohbetler bölümüne taşınır ve yalnızca biri sizden bahsettiğinde bildirim alırsınız.`,
  leave: 'Ayrıl',
  leaving: 'Ayrılınıyor…',
  cancel: 'İptal',
  couldntLeave: 'Ayrılınamadı. Tekrar deneyin.',
  showLess: 'Daha az göster',
}
