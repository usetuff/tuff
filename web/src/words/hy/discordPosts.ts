import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Webhook-ի հասցեն',
  where: 'Discord-ում բացեք ալիքի կարգավորումները, ապա Integrations → Webhooks և պատճենեք webhook-ի հասցեն։',
  willPost:
    'Այս նախագծի նոր առաջադրանքները, կատարված առաջադրանքները, մեկնաբանություններն ու հայտարարությունները կհրապարակվեն այդ ալիքում։ Այնտեղ ցանկացած մարդ կարող է կարդալ դրանք, նույնիսկ եթե Tuff-ում չէ։',
  post: 'Հրապարակել Discord-ում',
  posting: (name: string, who: string) => `Հրապարակվում է «${name}» webhook-ով։ Ընտրել է՝ ${who}։`,
  stopped: 'Կանգնեցված է․ Tuff-ն այլևս չի կարող հրապարակել այս ալիքում։ Նորից տեղադրեք webhook-ի հասցեն։',
  stop: 'Դադարեցնել հրապարակումը',
  noChannel: 'Առանց ալիքի',
  ownerSets: 'Սա կարող է կարգավորել աշխատանքային տարածքի սեփականատերը։',
}
