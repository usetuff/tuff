import type * as en from '../new.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const NEW: Words<typeof en.NEW> = {
  projectName: 'Proje adı',
  waitingForUpload: 'Yüklemenin bitmesi bekleniyor…',
  toCreate: 'Oluşturmak için ⌘↵',
  theNewTask: 'yeni görev',
  taskTitle: 'Görev başlığı',
  noList: 'Liste yok',
  noOne: 'Kimse',
  labels: (n: number) => `${count(n)} etiket`,
  dueOfNewTask: 'Yeni görevin bitiş tarihi',
  startOfNewTask: 'Yeni görevin başlangıç tarihi',
  postTitle: 'Duyuru başlığı',
  writePost: 'Duyurunuzu yazın…',
  post: 'Yayınla',
  saveDraft: 'Taslağı kaydet',
  toPost: 'Yayınlamak için ⌘↵',
  createMore: 'Daha fazla oluştur',
  taskCreated: 'Görev oluşturuldu',
  openIt: 'Aç',
  startFrom: 'Bir şablondan başla',
  noTemplates: 'Henüz şablon yok',
  noTemplatesHint: 'Bir görevi ⋯ menüsünden şablon olarak kaydedin.',
  templateOptions: (name: string) => `Seçenekler: ${name}`,
  templateName: 'Şablon adı',
  rename: 'Yeniden adlandır',
  deleteTemplate: 'Şablonu sil',
  addsSubtasks: (n: number) => `${count(n)} alt görev ekler`,
}
