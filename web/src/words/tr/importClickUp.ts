import type * as en from '../importClickUp.js'
import type { Words } from '../../data/words.js'

export const IMPORT_CLICKUP: Words<typeof en.IMPORT_CLICKUP> = {
  hint: 'Her liste; görevleri, durumları, etiketleri, alt görevleri, kontrol listeleri ve yorumlarıyla bir proje olur.',
  key: 'ClickUp API token',
  where:
    'ClickUp → Settings → Apps → API Token bölümünden bir tane oluşturun. Yalnızca bu içe aktarma için kullanılır ve bittiğinde silinir.',
  token: 'API token',
  findLists: 'Listeleri bul',
  next: 'İleri',
  chooseAll: (name: string) => `${name} içindeki tüm listeleri seç`,
  tooMany: 'En fazla elli liste seçin.',
  pace: 'ClickUp’ın küçük planları saatte yaklaşık 2.000 göreve izin verir.',
}
