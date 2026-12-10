import type * as en from '../agentMessages.js'
import type { Words } from '../../data/words.js'

export const AGENT_MESSAGES: Words<typeof en.AGENT_MESSAGES> = {
  now: 'Süren işe ekle',
  nowHint: (name: string) => `${name} bunu adımlar arasında okur`,
  next: 'Sonraki çalıştırma',
  nextHint: (name: string) => `${name} bunu bu çalıştırma bitince okur`,
  restart: 'Yeniden başlat',
  restartHint: 'Bu çalıştırmayı durdurur ve mesajınızla yeniden başlar',
  notSent: (name: string) => `${name} ajanına gönderilmedi`,
  notSentHint: 'Yalnızca bir yorum. Ajandan bahsetmezseniz ona ulaşmaz.',
  how: (name: string) => `${name} bunu nasıl alır`,
  waitingFor: (name: string) => `${name} ajanının sonraki çalıştırması bekleniyor`,
  sentWhenContinues: 'Devam ettiğinde gönderilir',
  edit: 'Düzenle',
  remove: 'Kaldır',
  couldntRemove: 'Kaldırılamadı. Tekrar deneyin.',
  sent: (name: string) => `${name} ajanına gönderildi`,
  waits: (name: string) => `${name} ajanının sonraki çalıştırmasını bekler`,
  restarting: (name: string) => `${name} bununla yeniden başlayacak`,
  got: (name: string) => `${name} bunu aldı`,
  removed: (name: string) => `${name} ajanının kuyruğundan kaldırıldı`,
}
