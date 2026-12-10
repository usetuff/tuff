import type * as en from '../docTemplates.js'
import type { Words } from '../../data/words.js'

export const DOC_TEMPLATE: Words<typeof en.DOC_TEMPLATE> = {
  templates: 'Template',
  template: 'Template',
  brief: 'Brief',
  meeting: 'Catatan rapat',
  spec: 'Spesifikasi',
  report: 'Laporan klien',
  inProject: (name: string) => `Di ${name}`,
  saveAsTemplate: 'Simpan sebagai template',
  savedAsTemplate: 'Disimpan sebagai template',
  noLongerTemplate: 'Bukan template lagi',
  couldNotSave: 'Tidak dapat menyimpannya sebagai template',
}
