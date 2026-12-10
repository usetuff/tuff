import type * as en from '../emptyChannels.js'
import type { Words } from '../../data/words.js'

export const EMPTY_CHANNELS: Words<typeof en.EMPTY_CHANNELS> = {
  head: 'Canales vacíos',
  nobody: 'No hay nadie en este canal',
  open: 'Abrir al proyecto',
  remove: 'Eliminar',
  reveals: (project: string) => `Todos los de ${project} verán los mensajes y los archivos de este canal.`,
  cancel: 'Cancelar',
  failed: 'No se pudo cambiar el canal. Inténtalo de nuevo.',
}
