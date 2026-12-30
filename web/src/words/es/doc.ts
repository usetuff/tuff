import type * as en from '../doc.js'
import type { Words } from '../../data/words.js'
import { one } from './grammar.js'

export const DOC: Words<typeof en.DOC> = {
  previous: 'Anterior',
  next: 'Siguiente',
  markUp: 'Dibujar',
  arrow: 'Flecha',
  box: 'Recuadro',
  pen: 'Lápiz',
  addToReply: 'Añadir a tu respuesta',
  markFailed: 'No se pudo preparar la imagen. Inténtalo de nuevo.',
  gone: (name: string) => `${name} — ya no está disponible`,
  privatePicture: 'Imagen no disponible',
  offline: (name: string) => `${name} — no disponible sin conexión`,
  downloadName: (name: string) => `Descargar ${name}`,
  download: 'Descargar',
  file: 'Archivo',
  couldNotShow: 'No se pudo mostrar.',
  attachments: (n: number) => (one(n) ? `${n} archivo adjunto` : `${n} archivos adjuntos`),
  downloadAll: 'Descargar todo',
  open: 'Abrir',
}
