import type * as en from '../phoneTabs.js'
import type { Words } from '../../data/words.js'

export const PHONE_TABS: Words<typeof en.PHONE_TABS> = {
  places: 'Navigazione',
  tasks: 'Attività',
  /* The place, every room: Conversazioni elsewhere, Chat where a tab has room for one word. */
  chat: 'Chat',
  more: 'Altro',
  search: 'Cerca',
  workspaceSettings: 'Impostazioni dell’area di lavoro',
  accountSettings: 'Impostazioni dell’account',
}
