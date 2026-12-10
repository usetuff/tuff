import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'

/* Slack has no Indonesian: its own buttons and screens are named as an
   Indonesian reader sees them there, in English. */
export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'Ekspor itu tidak berisi saluran apa pun.',
  notAnExport: 'Tidak dapat membaca file ini sebagai ekspor Slack. Gunakan file .zip dari Import & export data di Slack.',
  stopped: 'Impor berhenti di tengah jalan. Pesan yang sudah masuk tetap disimpan, tetapi sisanya tidak dapat ditambahkan di sini.',
  attachedInSlack: (name: string) => `Dilampirkan di Slack: ${name}`,
  importFromSlack: 'Impor dari Slack',
  howTo: 'Cara mengekspor dari Slack',
  progress: (done: number, of: number, what: 'files' | 'messages') => `${done} dari ${of} ${what === 'files' ? 'file' : 'pesan'}`,
  brings: 'Mengimpor utas, nama, waktu, dan file.',
  import: 'Impor',
  days: (n: number) => `${n} hari`,
  gotIt: 'Mengerti',
  freePlan:
    'Ekspor standar hanya mencakup saluran publik. Saluran pribadi dan pesan langsung memerlukan paket Slack berbayar dan persetujuan Slack untuk mengekspor semua percakapan. Di paket gratis Slack, ekspor mencakup pesan dan file 90 hari terakhir.',
  step1: 'Buka pengaturan ruang kerja',
  step1Said:
    'Di Slack pada komputer, klik Admin di bilah sisi, lalu Workspace settings. Hanya pemilik dan admin ruang kerja Slack yang dapat melakukannya.',
  home: 'Home',
  dms: 'DMs',
  admin: 'Admin',
  manageMembers: 'Manage members',
  workspaceSettings: 'Workspace settings',
  billing: 'Billing',
  step2: 'Security → Import & export data',
  step2Said: 'Workspace settings terbuka di browser Anda. Buka tab Security lalu klik Import & export data.',
  settings: 'Settings',
  security: 'Security',
  permissions: 'Permissions',
  authentication: 'Authentication',
  importExport: 'Import & export data',
  step3: 'Pilih tanggal lalu klik Start Export',
  step3Said:
    'Di tab Export, pilih rentang tanggal atau biarkan Entire history, lalu klik Start Export. Slack membuat file-nya di latar belakang.',
  export: 'Export',
  dateRange: 'Export date range: Entire history ▾',
  startExport: 'Start Export',
  step4: 'Unduh file .zip',
  step4Said: 'Slack akan mengirim email saat file siap. Buka tautan di email itu lalu klik Ready for download untuk menyimpan file .zip.',
  exportReady: '✉ Your Slack export is ready',
  workspaceExport: 'Workspace export · .zip',
  readyForDownload: 'Ready for download',
  step5: 'Impor di sini',
  step5Said: 'Kembali ke sini, klik Impor dari Slack, pilih file .zip, pilih salurannya, lalu klik Impor.',
  exampleChannel: '◉ #general · 120 hari',
}
