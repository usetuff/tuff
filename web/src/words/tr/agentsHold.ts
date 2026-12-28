import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'Ajanlar durduruldu.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'Ajanları aç',
  stopAll: 'Tüm ajanları durdur',
  stopAllEllipsis: 'Tüm ajanları durdur…',
  stopHint: 'Bu çalışma alanındaki tüm ajanları tek seferde durdurur.',
  stoppedHead: 'Ajanlar durduruldu',
  stoppedHint: 'Siz yeniden açana kadar hiçbir ajan çalışmaz.',
  ask: 'Tüm ajanlar durdurulsun mu?',
  going: 'Süren çalışmalar durdurulur. Kendiliğinden yeniden başlamaz.',
  nothingNew: 'Yeni bir şey başlamaz. Ajanlara verilen işler siz onları açana kadar bekler.',
  schedules: 'Zamanlamalar bekler. Bu sırada kaçırılan çalıştırmalar atlanır.',
  reading: 'Ajanlar, MCP bağlantıları ve API token’ları okuyabilir ama hiçbir şeyi değiştiremez.',
  deleted: 'Hiçbir şey silinmez.',
  stopping: 'Durduruluyor…',
  couldntStop: 'Ajanlar durdurulamadı. Tekrar deneyin.',
  couldntTurnOn: 'Ajanlar açılamadı. Tekrar deneyin.',
}
