import type * as en from '../discordPosts.js'
import type { Words } from '../../data/words.js'

export const DISCORD_POSTS: Words<typeof en.DISCORD_POSTS> = {
  head: 'Discord',
  address: 'Indirizzo del webhook',
  where: 'In Discord, apri le impostazioni del canale, poi Integrazioni → Webhook, e copia l’indirizzo del webhook.',
  willPost:
    'Le nuove attività, le attività completate, i commenti e gli annunci di questo progetto verranno pubblicati in quel canale. Chiunque ne faccia parte può leggerli, anche chi non usa Tuff.',
  post: 'Pubblica su Discord',
  posting: (name: string, who: string) => `Pubblicazione con il webhook “${name}”, impostata da ${who}.`,
  stopped: 'Interrotto: Tuff non può più pubblicare in questo canale. Incolla di nuovo l’indirizzo di un webhook.',
  stop: 'Interrompi la pubblicazione',
  noChannel: 'Nessun canale',
  ownerSets: 'Può configurarlo il proprietario dell’area di lavoro.',
}
