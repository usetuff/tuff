import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Canais vazios',
  nobody: 'Ninguém está neste canal',
  open: 'Abrir para o projeto',
  remove: 'Excluir',
  reveals: (project: string) => `Todos em ${project} vão ver as mensagens e os arquivos deste canal.`,
  cancel: 'Cancelar',
  failed: 'Não foi possível alterar o canal. Tente novamente.',
}
