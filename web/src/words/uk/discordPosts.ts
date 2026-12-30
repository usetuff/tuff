import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Адреса вебхука',
  where: 'У Discord відкрийте налаштування каналу, потім «Інтеграції» → «Вебхуки» і скопіюйте адресу вебхука.',
  willPost:
    'Нові й виконані завдання, коментарі та оголошення цього проєкту публікуватимуться в цьому каналі. Їх зможе прочитати будь-хто в ньому, навіть без Tuff.',
  post: 'Публікувати в Discord',
  posting: (name: string, who: string) => `Публікується через вебхук «${name}». Налаштовує: ${who}.`,
  stopped: 'Зупинено: Tuff більше не може публікувати в цьому каналі. Вставте адресу вебхука знову.',
  stop: 'Припинити публікації',
  noChannel: 'Без каналу',
  ownerSets: 'Це може налаштувати власник робочого простору.',
}
