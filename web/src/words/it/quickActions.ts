import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Azioni rapide',
  on: (handle: string) => `Azioni rapide · ${handle}`,
  mine: 'Tue',
  projects: 'Del progetto',
  none: 'Salva una richiesta che invii spesso, come “Rivedi questo” o “Scrivi i test”.',
  add: 'Nuova azione rapida',
  edit: (name: string) => `Modifica ${name}`,
  name: 'Nome',
  text: 'Cosa chiedere',
  agent: 'Agente',
  noAgent: 'Nessun agente',
  shared: 'Per tutti nel progetto',
  send: 'Invia come commento',
  sent: 'Inviato',
  agentGone: 'Il suo agente non è in questo progetto.',
  tooMany: 'Puoi tenerne fino a 20. Eliminane prima una.',
  failed: 'Non ha funzionato. Riprova.',
}
