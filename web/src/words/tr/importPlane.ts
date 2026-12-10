import type * as en from '../importPlane.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const IMPORT_PLANE: Words<typeof en.IMPORT_PLANE> = {
  hint: 'Her proje; iş öğeleri ve onların numaraları, durumları, etiketleri, döngüleri, modülleri, yorumları ve ekleriyle gelir.',
  key: 'Plane çalışma alanı ve API anahtarı',
  where:
    'Plane → Profile settings → Personal access tokens bölümünden bir anahtar oluşturun. Yalnızca bu içe aktarma için kullanılır ve bittiğinde silinir.',
  workspace: 'Plane çalışma alanı',
  apiKey: 'API anahtarı',
  next: 'İleri',
  items: (n: number) => `${count(n)} iş öğesi`,
}
