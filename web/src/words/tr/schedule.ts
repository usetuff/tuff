import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Zamanlama',
  none: 'Zamanlanmadı',
  scheduleOf: (what: string) => `${what} için zamanlama`,
  at: 'Saat',
  time: 'Saat',
  hourly: 'Sonrasında her saat başı',
  takeOff: 'Belirli bir saatte çalıştırma',
  next: (when: string) => `Sonraki çalıştırma: ${when}`,
  setBy: (name: string) => `Ayarlayan: ${name}`,
  paused: 'Duraklatıldı. Yeniden başlatmak için saati tekrar ayarlayın.',
  stopped: (n: number) => `Art arda ${n} başarısız çalıştırmadan sonra durduruldu. Yeniden başlatmak için saati tekrar ayarlayın.`,
  checksIn: (name: string) => `${name} bunu, görevlerine bir sonraki bakışında yapar.`,
  setUpRunner: 'Bir runner kurun',
  inRepeat: (said: string) => `Zamanlama: ${said}`,
  runNow: 'Şimdi çalıştır',
  runNowOf: (what: string) => `Şimdi çalıştır: ${what}`,
  ran: 'Başlatıldı. Ajanı birazdan ele alacak.',
  tooSoon: '15 dakikadan kısa süre önce çalıştı. Daha sonra tekrar deneyin.',
  couldntRun: 'Çalıştırılamadı. Tekrar deneyin.',
  agentPaused: 'Ajanı bu görevde duraklatılmış. Devam etmesi için Devam’a basın.',
  tryRun: 'Deneme çalıştırması',
  tryRunOf: (what: string) => `Deneme çalıştırması: ${what}. Ajan hiçbir şeyi değiştirmez, ne yapacağını söyler`,
  tried: 'Deneme başladı. Ajanı hiçbir şeyi değiştirmeden ne yapacağını söyleyecek.',
  cantTry: 'Şu anda burada deneme yapabilecek bir ajan yok. Bu görev üzerinde zaten biri çalışıyor olabilir.',
  couldntTry: 'Deneme başlatılamadı. Tekrar deneyin.',
  scheduledBy: (name: string) => `Zamanlamayla · ayarlayan: ${name}`,
  runNowBy: (name: string) => `Şimdi çalıştıran: ${name}`,
  tryRunBy: (name: string) => `Denemeyi başlatan: ${name}`,
  wouldDo: 'Ne yapacağı',
  wouldDoSeen: 'Bu görevi görebilen herkes bunu okuyabilir.',
  trialGaveWay: 'Durduruldu: yerini gerçek bir çalıştırma aldı',
  trialUnsupported: 'CLI’ı deneme çalıştırması yapamıyor',
  trialNoToken: 'Deneme, salt okunur erişimini alamadı',
  missed: 'Atlandı: runner’ı bağlı değildi',
  skipped: 'Atlandı',
  /* *Hafta içi her gün saat 09:00*, *Her gün, saat 08:00 itibarıyla 2 saatte bir*:
     the time stands after *saat*, so no suffix is put on it. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Her saat başı'
      const every = at.hours === 1 ? 'her saat başı' : `${at.hours} saatte bir`
      return `${at.days}, saat ${at.time} itibarıyla ${every}`
    }
    return `${at.days} saat ${at.time}`
  },
}
