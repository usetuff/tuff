import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Ogni progetto arriva con i suoi work item e i relativi numeri, stati, etichette, cicli, moduli, commenti e allegati.',
  key: 'Area di lavoro Plane e chiave API',
  where:
    'Crea una chiave in Plane → Profile settings → Personal access tokens. Viene usata solo per questa importazione ed eliminata quando finisce.',
  workspace: 'Area di lavoro Plane',
  apiKey: 'Chiave API',
  next: 'Avanti',
  items: (n: number) => `${n} work item`,
}
