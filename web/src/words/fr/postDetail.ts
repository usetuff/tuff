import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Retour aux annonces',
  subscribe: 'Suivre',
  subscribed: 'Suivie',
  gone: 'Cette annonce n’est pas disponible. Elle a peut-être été supprimée, ou elle se trouve dans un projet dont vous ne faites pas partie.',
  unsaved: 'Impossible d’enregistrer. Réessayez — vos modifications sont toujours là.',
  more: 'Plus d’options',
  linkCopied: 'Lien copié',
  couldNotCopy: 'Impossible de copier le lien',
  copyLink: 'Copier le lien',
  deletePost: 'Supprimer l’annonce',
  editPost: 'Modifier l’annonce',
  doneEditing: 'Terminé',
  deleteTheirs: (who: string) => `Supprimer l’annonce de ${who} pour tout le monde ? Vous pourrez annuler juste après.`,
  deleted: (title: string) => `Annonce supprimée : ${title}`,
  keep: 'Annuler',
  deleteIt: 'Supprimer',
  asked: (schedule: string) => ` · posée ${schedule}`,
  whatAbout: 'De quoi s’agit-il ?',
  nothingWritten: 'Rien d’écrit pour l’instant.',
  draft: 'Brouillon',
  publish: 'Publier',
  draftOnlyYou: 'Vous seul pouvez voir ce brouillon',
  couldNotPublish: 'Impossible de publier. Réessayez.',
}
