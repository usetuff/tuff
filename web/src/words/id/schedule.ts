import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Jadwal',
  none: 'Tidak dijadwalkan',
  scheduleOf: (what: string) => `Jadwal ${what}`,
  at: 'Pukul',
  time: 'Waktu',
  hourly: 'Setiap jam setelahnya',
  takeOff: 'Jangan jalankan pada waktu tertentu',
  next: (when: string) => `Run berikutnya: ${when}`,
  setBy: (name: string) => `Diatur oleh ${name}`,
  paused: 'Dijeda. Setel waktunya lagi untuk memulai ulang.',
  stopped: (n: number) => `Dihentikan setelah ${n} kali gagal berturut-turut. Setel waktunya lagi untuk memulai ulang.`,
  checksIn: (name: string) => `${name} akan mengerjakannya saat memeriksa tugasnya lagi.`,
  setUpRunner: 'Siapkan runner',
  inRepeat: (said: string) => `Jadwal: ${said}`,
  runNow: 'Jalankan sekarang',
  runNowOf: (what: string) => `Jalankan ${what} sekarang`,
  ran: 'Dimulai. Agennya akan segera mengambilnya.',
  tooSoon: 'Tugas ini dijalankan kurang dari 15 menit yang lalu. Coba lagi nanti.',
  couldntRun: 'Tidak dapat menjalankannya. Coba lagi.',
  agentPaused: 'Agennya sedang dijeda di tugas ini. Tekan Lanjutkan agar agen melanjutkan.',
  tryRun: 'Uji coba',
  tryRunOf: (what: string) => `Uji coba ${what}: agen tidak mengubah apa pun dan memberi tahu apa yang akan dilakukannya`,
  tried: 'Uji coba dimulai. Agennya akan memberi tahu apa yang akan dilakukannya, tanpa mengubah apa pun.',
  cantTry: 'Tidak ada agen di sini yang dapat melakukan uji coba sekarang. Mungkin sudah ada yang mengerjakan tugas ini.',
  couldntTry: 'Tidak dapat memulai uji coba. Coba lagi.',
  scheduledBy: (name: string) => `Sesuai jadwal · diatur oleh ${name}`,
  runNowBy: (name: string) => `Dijalankan sekarang oleh ${name}`,
  tryRunBy: (name: string) => `Uji coba oleh ${name}`,
  wouldDo: 'Yang akan dilakukannya',
  wouldDoSeen: 'Semua orang yang dapat melihat tugas ini dapat membaca ini.',
  trialGaveWay: 'Berhenti: run sungguhan menggantikannya',
  trialUnsupported: 'CLI-nya tidak dapat melakukan uji coba',
  trialNoToken: 'Uji coba tidak mendapat akses hanya-bacanya',
  missed: 'Dilewati: runner-nya tidak terhubung',
  skipped: 'Dilewati',
  /* *Setiap hari kerja pukul 09:00*, *Setiap hari, setiap 2 jam mulai pukul 08:00*. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Setiap jam'
      const every = at.hours > 1 ? `setiap ${at.hours} jam` : 'setiap jam'
      return `${at.days}, ${every} mulai pukul ${at.time}`
    }
    return `${at.days} pukul ${at.time}`
  },
}
