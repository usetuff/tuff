import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'Szybkie akcje',
  on: (handle: string) => `Szybkie akcje · ${handle}`,
  mine: 'Twoje',
  projects: 'Projektu',
  none: 'Zapisz prośbę, którą często wysyłasz, np. „Sprawdź to” albo „Napisz testy”.',
  add: 'Nowa szybka akcja',
  edit: (name: string) => `Edytuj: ${name}`,
  name: 'Nazwa',
  text: 'O co poprosić',
  agent: 'Agent',
  noAgent: 'Bez agenta',
  shared: 'Dla wszystkich w projekcie',
  send: 'Wyślij jako komentarz',
  sent: 'Wysłano',
  agentGone: 'Jej agenta nie ma w tym projekcie.',
  tooMany: 'Możesz zachować do 20. Najpierw usuń jedną.',
  failed: 'Nie udało się. Spróbuj ponownie.',
}
