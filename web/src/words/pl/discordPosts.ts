import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Adres webhooka',
  where: 'W Discordzie otwórz ustawienia kanału, potem Integracje → Webhooki i skopiuj adres webhooka.',
  willPost:
    'Nowe i ukończone zadania, komentarze i ogłoszenia z tego projektu będą publikowane na tym kanale. Każdy, kto na nim jest, może je przeczytać, nawet jeśli nie ma go w Tuff.',
  post: 'Publikuj na Discordzie',
  posting: (name: string, who: string) => `Publikowanie przez webhook „${name}”, ustawił(a): ${who}.`,
  stopped: 'Zatrzymano: Tuff nie może już publikować na tym kanale. Wklej ponownie adres webhooka.',
  stop: 'Przestań publikować',
  noChannel: 'Bez kanału',
  ownerSets: 'Może to ustawić właściciel przestrzeni roboczej.',
}
