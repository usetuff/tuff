import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Webhook adresi',
  where: 'Discord’da kanalın ayarlarını açın, Entegrasyonlar → Webhook’lar bölümüne gidin ve webhook adresini kopyalayın.',
  willPost:
    'Bu projedeki yeni görevler, tamamlanan görevler, yorumlar ve duyurular o kanalda paylaşılacak. Kanaldaki herkes, Tuff’ta olmasa bile bunları okuyabilir.',
  post: 'Discord’da paylaş',
  posting: (name: string, who: string) => `“${name}” webhook’u ile paylaşılıyor. Ayarlayan: ${who}.`,
  stopped: 'Durduruldu: Tuff artık bu kanalda paylaşım yapamıyor. Yeniden bir webhook adresi yapıştırın.',
  stop: 'Paylaşımı durdur',
  noChannel: 'Kanal yok',
  ownerSets: 'Bunu çalışma alanı sahibi ayarlayabilir.',
}
