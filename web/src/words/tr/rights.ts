import type * as en from '../rights.js'
import type { Words } from '../../data/words.js'

export const RIGHTS_SAID: Words<typeof en.RIGHTS_SAID> = {
  createTasks: 'Görev oluşturma',
  deleteTasks: 'Görev silme',
  createChannels: 'Kanal oluşturma',
  deleteChannels: 'Kanal silme',
  editOthers: 'Başkalarının görevlerini düzenleme',
  changeSettings: 'Ayarları değiştirme',
  editOthersHint: 'Duyurularını, belgelerini ve yorumlarını da',
  deleteTasksHint: 'Başkalarının belgelerini, dosyalarını ve bağlantılarını da',
}
