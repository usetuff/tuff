import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: 'Diğer uygulamalar',
  ntfyAbout: 'Bildirimlerinizi ntfy uygulamasında, ntfy.sh veya kendi sunucunuz üzerinden alın.',
  discordAbout: 'Bildirimlerinizi kendi Discord kanalınızda alın.',
  setUp: 'Kur',
  topicAddress: 'Konu adresi',
  topicWhere:
    'ntfy uygulamasında bir konuya abone olun ve adresini buraya yapıştırın. Tahmin edilmesi zor bir ad seçin: adı bilen herkes bildirimlerinizi okuyabilir.',
  token: 'Konu istiyorsa erişim belirteci',
  sharedLimit:
    'ntfy.sh, Tuff’ın gönderebileceği mesaj sayısını sınırlar ve bu sınırı buradaki herkes paylaşır. Ücretli bir ntfy.sh hesabının belirteciyle kendi sınırınız olur.',
  willSend: 'Cihazlarınızdaki bildirimlerin aynısını alırsınız: bir başlık ve ne olduğunu anlatan bir satır. Sessiz saatler geçerlidir.',
  channelSees: 'O kanaldaki herkes bunları okuyabilir.',
  sendingTo: (where: string) => `Gönderilen yer: ${where}`,
  lastSent: (when: string) => `son gönderim ${when}`,
  nothingYet: 'henüz bir şey gönderilmedi',
  test: 'Deneme gönder',
  testSent: 'Deneme gönderildi. Ulaştığını kontrol edin.',
  failed: 'Kaydedilemedi. Bağlantınızı kontrol edip tekrar deneyin.',
  errUnreachable: 'Sunucu yanıt vermiyor.',
  errPrivate: 'Bu sunucu özel bir ağda ve Tuff oraya gönderemiyor.',
  errNotNtfy: 'Bu sunucu ntfy gibi yanıt vermiyor. Adresi kontrol edin.',
  errBusy: 'Hizmete çok fazla mesaj gidiyor.',
  errMessage: 'Hizmet son bildirimi kabul etmedi.',
  errOther: 'Son bildirim ulaşmadı.',
  trying: 'Tuff tekrar deneyecek.',
  endRefused: 'Durduruldu: ntfy konuyu veya belirteci reddetti. Yeniden kurun.',
  endGone: 'Durduruldu: bu webhook artık yok. Yeniden kurun.',
  endUnreachable: 'Durduruldu: üç gündür hiçbir şey ulaşmadı. Yeniden kurun.',
  endSignedOut: 'Cihazlarınızda oturum kapatılınca kapandı. Yeniden kurun.',
  endOther: 'Durduruldu. Yeniden kurun.',
  alsoStops: 'Diğer cihazlarda oturumu kapatmak, bildirimlerinizin ntfy ve Discord’a gönderilmesini de durdurur.',
}
