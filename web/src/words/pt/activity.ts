import type * as en from '../activity.js'
import type { Words } from '../../data/words.js'

export const ACTIVITY: Words<typeof en.ACTIVITY> = {
  findIn: 'Pesquisar na atividade',
  all: 'Tudo',
  noneMatch: (words: string) => `Nenhuma atividade corresponde a “${words}”.`,
  noneIn: (tab: string) => `Nenhuma atividade em ${tab} ainda.`,
  emptyBody: 'Tudo o que acontece neste projeto aparece aqui, com quem fez e quando.',
  showMore: 'Mostrar mais',
}
