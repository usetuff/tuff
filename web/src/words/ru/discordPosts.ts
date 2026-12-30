import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Адрес вебхука',
  where: 'В Discord откройте настройки канала, затем «Интеграция» → «Вебхуки» и скопируйте адрес вебхука.',
  willPost:
    'Новые и выполненные задачи, комментарии и объявления этого проекта будут публиковаться в этом канале. Их может прочитать любой, кто в нём есть, даже если его нет в Tuff.',
  post: 'Публиковать в Discord',
  posting: (name: string, who: string) => `Публикуется через вебхук «${name}». Настроил(а) ${who}.`,
  stopped: 'Остановлено: Tuff больше не может публиковать в этом канале. Вставьте адрес вебхука снова.',
  stop: 'Остановить публикацию',
  noChannel: 'Без канала',
  ownerSets: 'Это может настроить владелец рабочего пространства.',
}
