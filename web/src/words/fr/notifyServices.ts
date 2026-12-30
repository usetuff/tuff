import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: 'Autres applications',
  ntfyAbout: 'Recevez vos notifications dans l’application ntfy, depuis ntfy.sh ou votre propre serveur.',
  discordAbout: 'Recevez vos notifications dans un canal Discord à vous.',
  setUp: 'Configurer',
  topicAddress: 'Adresse du sujet',
  topicWhere:
    'Abonnez-vous à un sujet dans l’application ntfy et collez son adresse ici. Choisissez un nom difficile à deviner : quiconque le connaît peut lire vos notifications.',
  token: 'Jeton d’accès, si le sujet en demande un',
  sharedLimit:
    'ntfy.sh limite le nombre de messages que Tuff peut envoyer, et tout le monde ici partage cette limite. Avec le jeton d’un compte ntfy.sh payant, vous avez la vôtre.',
  willSend:
    'Vous recevrez les mêmes notifications que sur vos appareils : un titre et une ligne sur ce qui s’est passé. Les heures de silence s’appliquent.',
  channelSees: 'Toute personne présente dans ce canal peut les lire.',
  sendingTo: (where: string) => `Envoi vers ${where}`,
  lastSent: (when: string) => `dernier envoi ${when}`,
  nothingYet: 'rien d’envoyé pour l’instant',
  test: 'Envoyer un test',
  testSent: 'Test envoyé. Vérifiez qu’il est arrivé.',
  failed: 'Impossible d’enregistrer. Vérifiez votre connexion et réessayez.',
  errUnreachable: 'Le serveur ne répond pas.',
  errPrivate: 'Ce serveur est sur un réseau privé, et Tuff ne peut pas y envoyer.',
  errNotNtfy: 'Ce serveur ne répond pas comme ntfy. Vérifiez l’adresse.',
  errBusy: 'Le service reçoit trop de messages.',
  errMessage: 'Le service n’a pas accepté la dernière notification.',
  errOther: 'La dernière notification n’est pas arrivée.',
  trying: 'Tuff réessaiera.',
  endRefused: 'Arrêté : ntfy a refusé le sujet ou le jeton. Configurez-le à nouveau.',
  endGone: 'Arrêté : ce webhook n’existe plus. Configurez-le à nouveau.',
  endUnreachable: 'Arrêté : rien n’est arrivé depuis trois jours. Configurez-le à nouveau.',
  endSignedOut: 'Désactivé quand vos appareils ont été déconnectés. Configurez-le à nouveau.',
  endOther: 'Arrêté. Configurez-le à nouveau.',
  alsoStops: 'Déconnecter les autres appareils arrête aussi l’envoi de vos notifications vers ntfy et Discord.',
}
