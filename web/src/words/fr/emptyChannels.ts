import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Canaux vides',
  nobody: 'Personne n’est dans ce canal',
  open: 'Ouvrir au projet',
  remove: 'Supprimer',
  reveals: (project: string) => `Tout le monde dans ${project} verra les messages et les fichiers de ce canal.`,
  cancel: 'Annuler',
  failed: 'Impossible de modifier le canal. Réessayez.',
}
