import type * as en from '../forward.js'
import type { Words } from '../../data/words.js'

export const FORWARD: Words<typeof en.FORWARD> = {
  forward: 'Przekaż dalej',
  head: 'Przekaż wiadomość dalej',
  find: 'Kanał lub osoba',
  channels: 'Kanały',
  people: 'Osoby',
  nothing: 'Nie ma nic ani nikogo o tej nazwie.',
  note: 'Dodaj notatkę',
  closed: 'Ta wiadomość pochodzi z prywatnej rozmowy.',
  oneWillRead: (who: string) => `${who} będzie móc przeczytać tę wiadomość i otworzyć jej pliki.`,
  oneWillReadOnly: (who: string) => `${who} będzie móc przeczytać tę wiadomość.`,
  everyoneWillRead: (where: string) => `Wszyscy w ${where} będą mogli przeczytać tę wiadomość i otworzyć jej pliki.`,
  everyoneWillReadOnly: (where: string) => `Wszyscy w ${where} będą mogli przeczytać tę wiadomość.`,
  sent: (where: string) => `Przekazano do: ${where}`,
  forwarded: 'Przekazano',
  from: (where: string) => `Z ${where}`,
  fromDirect: 'Z wiadomości bezpośredniej',
  full: 'W przestrzeni roboczej skończyło się miejsce, więc nie można wysłać plików.',
  failed: 'Nie udało się przekazać wiadomości. Spróbuj ponownie.',
}
