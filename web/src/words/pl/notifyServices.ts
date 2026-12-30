import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: 'Inne aplikacje',
  ntfyAbout: 'Otrzymuj powiadomienia w aplikacji ntfy, z ntfy.sh lub własnego serwera.',
  discordAbout: 'Otrzymuj powiadomienia na własnym kanale Discord.',
  setUp: 'Skonfiguruj',
  topicAddress: 'Adres tematu',
  topicWhere:
    'Zasubskrybuj temat w aplikacji ntfy i wklej tutaj jego adres. Wybierz nazwę trudną do odgadnięcia: każdy, kto ją zna, może czytać Twoje powiadomienia.',
  token: 'Token dostępu, jeśli temat go wymaga',
  sharedLimit:
    'ntfy.sh ogranicza, ile wiadomości może wysłać Tuff, a ten limit jest wspólny dla wszystkich. Z tokenem płatnego konta ntfy.sh masz własny.',
  willSend:
    'Będziesz otrzymywać te same powiadomienia co na urządzeniach: tytuł i jeden wiersz o tym, co się stało. Godziny ciszy obowiązują.',
  channelSees: 'Każdy na tym kanale może je przeczytać.',
  sendingTo: (where: string) => `Wysyłanie do ${where}`,
  lastSent: (when: string) => `ostatnio wysłano ${when}`,
  nothingYet: 'nic jeszcze nie wysłano',
  test: 'Wyślij test',
  testSent: 'Test wysłany. Sprawdź, czy dotarł.',
  failed: 'Nie udało się zapisać. Sprawdź połączenie i spróbuj ponownie.',
  errUnreachable: 'Serwer nie odpowiada.',
  errPrivate: 'Ten serwer jest w sieci prywatnej i Tuff nie może tam wysyłać.',
  errNotNtfy: 'Ten serwer nie odpowiada jak ntfy. Sprawdź adres.',
  errBusy: 'Usługa dostaje zbyt wiele wiadomości.',
  errMessage: 'Usługa nie przyjęła ostatniego powiadomienia.',
  errOther: 'Ostatnie powiadomienie nie dotarło.',
  trying: 'Tuff spróbuje ponownie.',
  endRefused: 'Zatrzymano: ntfy odrzucił temat lub token. Skonfiguruj ponownie.',
  endGone: 'Zatrzymano: ten webhook już nie istnieje. Skonfiguruj ponownie.',
  endUnreachable: 'Zatrzymano: przez trzy dni nic nie dotarło. Skonfiguruj ponownie.',
  endSignedOut: 'Wyłączono po wylogowaniu Twoich urządzeń. Skonfiguruj ponownie.',
  endOther: 'Zatrzymano. Skonfiguruj ponownie.',
  alsoStops: 'Wylogowanie z innych urządzeń zatrzymuje też wysyłanie powiadomień do ntfy i Discorda.',
}
