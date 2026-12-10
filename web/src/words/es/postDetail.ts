import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Volver a Anuncios',
  subscribe: 'Seguir',
  subscribed: 'Siguiendo',
  gone: 'Este anuncio no está disponible. Puede que se haya eliminado o que esté en un proyecto del que no formas parte.',
  unsaved: 'No se pudo guardar. Inténtalo de nuevo; tus cambios siguen aquí.',
  more: 'Más',
  linkCopied: 'Enlace copiado',
  couldNotCopy: 'No se pudo copiar el enlace',
  copyLink: 'Copiar enlace',
  deletePost: 'Eliminar anuncio',
  editPost: 'Editar anuncio',
  doneEditing: 'Listo',
  deleteTheirs: (who: string) => `¿Eliminar el anuncio de ${who} para todos? Podrás deshacerlo justo después.`,
  deleted: (title: string) => `Se ha eliminado ${title}`,
  keep: 'Cancelar',
  deleteIt: 'Eliminar',
  asked: (schedule: string) => ` · se pregunta ${schedule}`,
  whatAbout: '¿De qué trata?',
  nothingWritten: 'Aún no hay nada escrito.',
  draft: 'Borrador',
  publish: 'Publicar',
  draftOnlyYou: 'Solo tú puedes ver este borrador',
  couldNotPublish: 'No se pudo publicar. Inténtalo de nuevo.',
}
