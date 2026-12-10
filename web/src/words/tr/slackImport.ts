import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

/* Slack has no Turkish: the steps name its screens in the English a
   Turkish reader sees there — Admin, Workspace settings, Start Export. */
export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'Bu dışa aktarımda hiç kanal yok.',
  notAnExport: 'Bu dosya bir Slack dışa aktarımı olarak okunamadı. Slack’te Import & export data bölümündeki .zip dosyasını kullanın.',
  stopped: 'İçe aktarma yarıda durdu. Gelen mesajlar korunur ama geri kalanı buraya eklenemez.',
  attachedInSlack: (name: string) => `Slack’te eklenen: ${name}`,
  importFromSlack: 'Slack’ten içe aktar',
  howTo: 'Slack’ten nasıl dışa aktarılır',
  progress: (done: number, of: number, what: 'files' | 'messages') =>
    `${count(of)} ${what === 'files' ? 'dosyadan' : 'mesajdan'} ${count(done)}`,
  brings: 'İleti dizilerini, adları, saatleri ve dosyaları içe aktarır.',
  import: 'İçe aktar',
  days: (n: number) => `${count(n)} gün`,
  gotIt: 'Anladım',
  freePlan:
    'Standart bir dışa aktarım yalnızca herkese açık kanalları içerir. Özel kanallar ve doğrudan mesajlar için ücretli bir Slack planı ve tüm konuşmaları dışa aktarmak için Slack’in onayı gerekir. Slack’in ücretsiz planında dışa aktarım, son 90 günün mesajlarını ve dosyalarını kapsar.',
  step1: 'Workspace settings’i açın',
  step1Said:
    'Bilgisayarda Slack’te kenar çubuğundaki Admin’e, ardından Workspace settings’e tıklayın. Bunu yalnızca Slack çalışma alanının sahipleri ve yöneticileri yapabilir.',
  home: 'Home',
  dms: 'DMs',
  admin: 'Admin',
  manageMembers: 'Manage members',
  workspaceSettings: 'Workspace settings',
  billing: 'Billing',
  step2: 'Security → Import & export data',
  step2Said: 'Workspace settings tarayıcınızda açılır. Security sekmesini açın ve Import & export data’ya tıklayın.',
  settings: 'Settings',
  security: 'Security',
  permissions: 'Permissions',
  authentication: 'Authentication',
  importExport: 'Import & export data',
  step3: 'Tarihleri seçip Start Export’a tıklayın',
  step3Said:
    'Export sekmesinde bir tarih aralığı seçin veya Entire history’yi bırakın, ardından Start Export’a tıklayın. Slack dosyayı arka planda oluşturur.',
  export: 'Export',
  dateRange: 'Export date range: Entire history ▾',
  startExport: 'Start Export',
  step4: '.zip dosyasını indirin',
  step4Said:
    'Dosya hazır olduğunda Slack size e-posta gönderir. E-postadaki bağlantıyı açın ve .zip dosyasını kaydetmek için Ready for download’a tıklayın.',
  exportReady: '✉ Your Slack export is ready',
  workspaceExport: 'Workspace export · .zip',
  readyForDownload: 'Ready for download',
  step5: 'Buraya içe aktarın',
  step5Said: 'Buraya dönüp Slack’ten içe aktar’a tıklayın, .zip dosyasını seçin, kanalı seçin ve İçe aktar’a tıklayın.',
  exampleChannel: '◉ #general · 120 gün',
}
