import type * as en from '../preview.js'
import type { Words } from '../../data/words.js'
import { count, one } from './grammar.js'

export const PREVIEW: Words<typeof en.PREVIEW> = {
  tooBig: 'Es demasiado grande para la vista previa. Descárgalo para abrirlo.',
  failed: 'No se puede mostrar la vista previa de este archivo. Descárgalo para abrirlo.',
  firstRows: (shown: number, total: number | null) =>
    total === null ? `Primeras ${count(shown)} filas` : `Primeras ${count(shown)} de ${count(total)} filas`,
  firstColumns: (shown: number, total: number) => `primeras ${count(shown)} de ${count(total)} columnas`,
  rows: (total: number) => (one(total) ? `${count(total)} fila` : `${count(total)} filas`),
  emptySheet: 'Esta hoja está vacía.',
  sheets: 'Hojas',
  picturesLeftOut: 'Algunas imágenes no se muestran aquí. Descarga el archivo para verlas.',
  emptyFile: 'Este archivo está vacío.',
}
