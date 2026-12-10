import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Voltar para Comunicados',
  subscribe: 'Seguir',
  subscribed: 'Seguindo',
  gone: 'Este comunicado não está disponível. Talvez tenha sido excluído ou esteja em um projeto do qual você não participa.',
  unsaved: 'Não foi possível salvar. Tente novamente — suas alterações continuam aqui.',
  more: 'Mais opções',
  linkCopied: 'Link copiado',
  couldNotCopy: 'Não foi possível copiar o link',
  copyLink: 'Copiar link',
  deletePost: 'Excluir comunicado',
  editPost: 'Editar comunicado',
  doneEditing: 'Concluído',
  deleteTheirs: (who: string) => `Excluir o comunicado de ${who} para todos? Você pode desfazer logo em seguida.`,
  deleted: (title: string) => `Comunicado excluído: ${title}`,
  keep: 'Cancelar',
  deleteIt: 'Excluir',
  asked: (schedule: string) => ` · perguntado ${schedule}`,
  whatAbout: 'Sobre o que é?',
  nothingWritten: 'Nada escrito ainda.',
  draft: 'Rascunho',
  publish: 'Publicar',
  draftOnlyYou: 'Só você pode ver este rascunho',
  couldNotPublish: 'Não foi possível publicar. Tente novamente.',
}
