import type * as en from '../emoji.js'
import type { Words } from '../../data/words.js'

export const EMOJI: Words<typeof en.EMOJI> = {
  search: 'Cari emoji',
  recent: 'Baru digunakan',
  people: 'Smiley & orang',
  nature: 'Hewan & alam',
  food: 'Makanan & minuman',
  activities: 'Aktivitas',
  travel: 'Perjalanan & tempat',
  objects: 'Objek',
  symbols: 'Simbol',
  flags: 'Bendera',
  skinTone: 'Warna kulit',
  tones: ['Default', 'Terang', 'Agak terang', 'Sedang', 'Agak gelap', 'Gelap'],
  noneFound: (q: string) => `Tidak ada emoji untuk “${q}”`,
  pickOne: 'Pilih emoji',
}
