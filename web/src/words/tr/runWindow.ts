import type * as en from '../runWindow.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const RUN_WINDOW: Words<typeof en.RUN_WINDOW> = {
  open: (name: string) => `${name} çalıştırmasını aç`,
  title: (name: string) => `${name} çalıştırması`,
  close: 'Kapat',
  passedBy: (name: string) => `Listesine taşıyan: ${name}`,
  unblockedBy: (name: string) => `Engeli kaldıran: ${name}`,
  messageFrom: (name: string) => `Gönderen: ${name}`,
  startedAt: (when: string) => `Başlangıç: ${when}`,
  took: (time: string) => `Süre: ${time}`,
  going: (time: string) => `Çalışıyor: ${time}`,
  on: (machine: string) => `${machine} üzerinde`,
  files: (n: number) => `${count(n)} dosya değişti`,
  commands: (n: number) => `${count(n)} komut`,
  showFiles: 'Değiştirdiği dosyaları göster',
  showCommands: 'Çalıştırdığı komutları göster',
  model: 'Model',
  tools: 'Araçlar',
  show: 'Göster',
  all: 'Tümü',
  messages: 'Mesajlar',
  toolsFilter: 'Araçlar',
  filesFilter: 'Dosyalar',
  commandsFilter: 'Komutlar',
  errors: 'Hatalar',
  find: 'Bu çalıştırmada ara',
  someOf: (n: number, of: number) => `${count(of)} adımdan ${count(n)} adım`,
  noMatch: 'Eşleşen adım yok.',
  showAll: (n: number) => `${count(n)} satırın tümünü göster`,
  showLess: 'Daha az göster',
}
