import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Ekspor papan Trello',
  where: 'Di Trello, buka menu papan → Share → Export as JSON, lalu pilih file-nya di sini. File dibaca di browser ini.',
  choose: 'Pilih file',
  reading: 'Membaca…',
  notBoard: 'Itu bukan ekspor papan Trello.',
  tooBig: 'File itu lebih dari 200 MB.',
  tooMany: 'Papan itu berisi lebih dari 20.000 kartu.',
  board: (cards: number, comments: number) => `${count(cards)} kartu, ${count(comments)} komentar`,
  archived: 'Bawa kartu yang diarsipkan',
  archivedHint: (n: number) => `${count(n)} kartu yang diarsipkan masuk ke daftar bernama Archived.`,
  loses:
    'File yang diunggah diberi nama dengan tautan ke kartunya. Komentar yang lebih lama dari 1.000 tindakan terakhir Trello tetap di Trello.',
  hint: 'Papan menjadi proyek, beserta daftar, kartu dan nomornya, label, tanggal, checklist, dan komentarnya.',
  sending: (n: number, of: number) => `Mengimpor… ${count(n)} dari ${count(of)}`,
  keepOpen: 'Biarkan halaman ini terbuka sampai selesai.',
}
