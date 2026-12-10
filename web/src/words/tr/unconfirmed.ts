import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: 'Çalışma alanlarınızı kontrol edin',
  body: 'Hesabınız, e-postanızı onaylamadan önce bu çalışma alanlarına katıldı. Bu siz değilseniz hesabınızı orada başka biri kullandı ve paylaştıkları sizin adınızla görünüyor.',
  hint: 'Tanıdıklarınıza katılın. Diğerlerinden ayrılın.',
  join: 'Katıl',
  leave: 'Ayrıl',
  owner: 'Bu çalışma alanının sahibi sizsiniz.',
  couldntSave: 'Kaydedilemedi. Tekrar deneyin.',
}
