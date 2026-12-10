import type * as en from '../topBar.js'
import type { Words } from '../../data/words.js'

/* A role by the name a person reads. The English is the role as the server
   says it; the Indonesian is the glossary's, in the same lower case. */
const ROLES: Record<string, string> = {
  owner: 'pemilik',
  admin: 'admin',
  member: 'anggota',
  guest: 'tamu',
  client: 'klien',
}

export const TOP_BAR: Words<typeof en.TOP_BAR> = {
  themeSystem: 'Tema: ikuti sistem',
  themeLight: 'Tema: terang',
  themeDark: 'Tema: gelap',
  back: 'Kembali',
  notifications: 'Notifikasi',
  unread: (n: number) => `Notifikasi, ${n} belum dibaca`,
  newElsewhere: 'Notifikasi baru di ruang kerja lain',
  newThere: 'Notifikasi baru',
  domainStopped: 'Domain Anda berhenti berfungsi',
  yourAccount: 'Akun Anda',
  active: 'Aktif',
  away: 'Tidak di tempat',
  busy: 'Jangan ganggu',
  accountSettings: 'Pengaturan akun',
  help: 'Bantuan',
  workspaceSettings: 'Pengaturan ruang kerja',
  opensAt: (where: string) => `Membuka ${where} di tab baru`,
  role: (r: string | null | undefined) => (r ? (ROLES[r] ?? r) : r),
}
