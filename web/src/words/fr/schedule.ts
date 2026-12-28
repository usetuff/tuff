import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: 'Programmation',
  none: 'Non programmée',
  scheduleOf: (what: string) => `Programmation de ${what}`,
  at: 'À',
  time: 'Heure',
  hourly: 'Toutes les heures ensuite',
  takeOff: 'Ne pas exécuter à heure fixe',
  next: (when: string) => `Prochaine exécution : ${when}`,
  setBy: (name: string) => `Programmée par ${name}`,
  paused: 'En pause. Définissez à nouveau l’heure pour la relancer.',
  stopped: (n: number) => `Arrêtée après ${n} échecs de suite. Définissez à nouveau l’heure pour la relancer.`,
  checksIn: (name: string) => `${name} s’en chargera la prochaine fois qu’il consultera ses tâches.`,
  setUpRunner: 'Configurer un runner',
  inRepeat: (said: string) => `Programmation : ${said}`,
  runNow: 'Exécuter maintenant',
  runNowOf: (what: string) => `Exécuter ${what} maintenant`,
  ran: 'Lancée. Son agent va bientôt s’y mettre.',
  tooSoon: 'Elle s’est exécutée il y a moins de 15 minutes. Réessayez plus tard.',
  couldntRun: 'Impossible de l’exécuter. Réessayez.',
  agentPaused: 'Son agent est en pause sur cette tâche. Appuyez sur Reprendre pour qu’il continue.',
  tryRun: 'Essai',
  tryRunOf: (what: string) => `Essayer ${what} : l’agent ne modifie rien et dit ce qu’il ferait`,
  tried: 'Essai lancé. Son agent dira ce qu’il ferait, sans rien modifier.',
  cantTry: 'Aucun agent ne peut faire d’essai maintenant. Un agent travaille peut-être déjà sur cette tâche.',
  couldntTry: 'Impossible de lancer l’essai. Réessayez.',
  scheduledBy: (name: string) => `Programmée · par ${name}`,
  runNowBy: (name: string) => `Exécutée maintenant par ${name}`,
  tryRunBy: (name: string) => `Essai par ${name}`,
  wouldDo: 'Ce qu’il ferait',
  wouldDoSeen: 'Toute personne qui voit cette tâche peut lire ceci.',
  trialGaveWay: 'Arrêté : une vraie exécution a pris sa place',
  trialUnsupported: 'Son CLI ne peut pas faire d’essai',
  trialNoToken: 'L’essai n’a pas pu obtenir son accès en lecture seule',
  missed: 'Ignorée : son runner n’était pas connecté',
  skipped: 'Ignorée',
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return 'Toutes les heures'
      const every = at.hours === 1 ? 'toutes les heures' : `toutes les ${at.hours} heures`
      return `${at.days}, ${every} à partir de ${at.time}`
    }
    return `${at.days} à ${at.time}`
  },
}
