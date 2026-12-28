import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'Les agents sont arrêtés.',
  byWhen: (name: string, when: string) => `${name}, ${when}`,
  turnOn: 'Réactiver les agents',
  stopAll: 'Arrêter tous les agents',
  stopAllEllipsis: 'Arrêter tous les agents…',
  stopHint: 'Arrête d’un coup tous les agents de cet espace de travail.',
  stoppedHead: 'Les agents sont arrêtés',
  stoppedHint: 'Aucun agent ne travaille tant que vous ne les réactivez pas.',
  ask: 'Arrêter tous les agents ?',
  going: 'Le travail en cours est arrêté. Il ne reprend pas tout seul.',
  nothingNew: 'Rien de nouveau ne démarre. Le travail confié aux agents attend que vous les réactiviez.',
  schedules: 'Les programmations attendent. Les exécutions manquées entre-temps sont ignorées.',
  reading: 'Les agents, les connexions MCP et les jetons d’API peuvent lire, mais ne peuvent rien modifier.',
  deleted: 'Rien n’est supprimé.',
  stopping: 'Arrêt en cours…',
  couldntStop: 'Impossible d’arrêter les agents. Réessayez.',
  couldntTurnOn: 'Impossible de réactiver les agents. Réessayez.',
}
