import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: 'Atanan',
  created: 'Oluşturulan',
  subscribed: 'Takip edilen',
  noneAssigned: 'Size atanmış görev yok',
  noneAssignedBody: 'Herhangi bir projede size atanan görevler burada görünür.',
  noneCreated: 'Oluşturduğunuz görev yok',
  noneCreatedBody: 'Herhangi bir projede oluşturduğunuz görevler burada görünür.',
  noneSubscribed: 'Takip ettiğiniz görev yok',
  noneSubscribedBody: 'Oluşturduğunuz veya yorum yaptığınız görevleri takip edersiniz; bunlar burada görünür.',
  noActivity: 'Henüz bir şey yok',
  noActivityBody: 'Oluşturduğunuz, değiştirdiğiniz, tamamladığınız veya yorum yaptığınız görevler en yeniden başlayarak burada görünür.',
}
