import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: 'Altre app',
  ntfyAbout: 'Ricevi le tue notifiche nell’app ntfy, da ntfy.sh o dal tuo server.',
  discordAbout: 'Ricevi le tue notifiche in un tuo canale Discord.',
  setUp: 'Configura',
  topicAddress: 'Indirizzo del topic',
  topicWhere:
    'Iscriviti a un topic nell’app ntfy e incolla qui il suo indirizzo. Scegli un nome difficile da indovinare: chiunque lo conosca può leggere le tue notifiche.',
  token: 'Token di accesso, se il topic lo richiede',
  sharedLimit:
    'ntfy.sh limita quanti messaggi Tuff può inviare, e tutti qui condividono quel limite. Con il token di un account ntfy.sh a pagamento hai il tuo.',
  willSend: 'Riceverai le stesse notifiche dei tuoi dispositivi: un titolo e una riga su cosa è successo. Valgono le ore di silenzio.',
  channelSees: 'Chiunque sia in quel canale può leggerle.',
  sendingTo: (where: string) => `Invio a ${where}`,
  lastSent: (when: string) => `ultimo invio ${when}`,
  nothingYet: 'ancora nessun invio',
  test: 'Invia una prova',
  testSent: 'Prova inviata. Controlla che sia arrivata.',
  failed: 'Impossibile salvare. Controlla la connessione e riprova.',
  errUnreachable: 'Il server non risponde.',
  errPrivate: 'Quel server è su una rete privata e Tuff non può inviare lì.',
  errNotNtfy: 'Quel server non risponde come ntfy. Controlla l’indirizzo.',
  errBusy: 'Il servizio sta ricevendo troppi messaggi.',
  errMessage: 'Il servizio non ha accettato l’ultima notifica.',
  errOther: 'L’ultima notifica non è arrivata.',
  trying: 'Tuff riproverà.',
  endRefused: 'Interrotto: ntfy ha rifiutato il topic o il token. Configuralo di nuovo.',
  endGone: 'Interrotto: quel webhook non esiste più. Configuralo di nuovo.',
  endUnreachable: 'Interrotto: non è arrivato nulla per tre giorni. Configuralo di nuovo.',
  endSignedOut: 'Disattivato quando i tuoi dispositivi sono stati disconnessi. Configuralo di nuovo.',
  endOther: 'Interrotto. Configuralo di nuovo.',
  alsoStops: 'Uscire dagli altri dispositivi interrompe anche l’invio delle tue notifiche a ntfy e Discord.',
}
