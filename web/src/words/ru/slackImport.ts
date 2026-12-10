import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

/* Slack has no Russian interface, so its own buttons and screens are named
   here as a Russian reader sees them there: in English. */
export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'В этом экспорте нет каналов.',
  notAnExport: 'Не удалось прочитать этот файл как экспорт Slack. Используйте .zip из раздела Import & export data в Slack.',
  stopped: 'Импорт остановился на полпути. Пришедшие сообщения сохранены, но остальные сюда добавить нельзя.',
  attachedInSlack: (name: string) => `Вложение в Slack: ${name}`,
  importFromSlack: 'Импорт из Slack',
  howTo: 'Как сделать экспорт из Slack',
  progress: (done: number, of: number, what: 'files' | 'messages') =>
    `${count(done)} из ${count(of)} ${
      what === 'files'
        ? plural(of, { one: 'файла', few: 'файлов', many: 'файлов', other: 'файла' })
        : plural(of, { one: 'сообщения', few: 'сообщений', many: 'сообщений', other: 'сообщения' })
    }`,
  brings: 'Переносит ветки, имена, время и файлы.',
  import: 'Импортировать',
  days: (n: number) => `${count(n)} ${plural(n, { one: 'день', few: 'дня', many: 'дней', other: 'дня' })}`,
  gotIt: 'Понятно',
  freePlan:
    'Обычный экспорт включает только открытые каналы. Для закрытых каналов и личных сообщений нужен платный тариф Slack и разрешение Slack на экспорт всех переписок. На бесплатном тарифе Slack экспорт охватывает сообщения и файлы за последние 90 дней.',
  step1: 'Откройте настройки рабочего пространства',
  step1Said:
    'В Slack на компьютере нажмите Admin на боковой панели, затем Workspace settings. Это могут сделать только владельцы и администраторы рабочего пространства Slack.',
  home: 'Home',
  dms: 'DMs',
  admin: 'Admin',
  manageMembers: 'Manage members',
  workspaceSettings: 'Workspace settings',
  billing: 'Billing',
  step2: 'Security → Import & export data',
  step2Said: 'Workspace settings откроется в браузере. Откройте вкладку Security и нажмите Import & export data.',
  settings: 'Settings',
  security: 'Security',
  permissions: 'Permissions',
  authentication: 'Authentication',
  importExport: 'Import & export data',
  step3: 'Выберите даты и нажмите Start Export',
  step3Said: 'На вкладке Export выберите период или оставьте Entire history, затем нажмите Start Export. Slack создаст файл в фоне.',
  export: 'Export',
  dateRange: 'Export date range: Entire history ▾',
  startExport: 'Start Export',
  step4: 'Скачайте .zip',
  step4Said: 'Slack пришлёт письмо, когда всё будет готово. Откройте ссылку из письма и нажмите Ready for download, чтобы сохранить .zip.',
  exportReady: '✉ Your Slack export is ready',
  workspaceExport: 'Workspace export · .zip',
  readyForDownload: 'Ready for download',
  step5: 'Импортируйте его здесь',
  step5Said: 'Вернитесь сюда, нажмите «Импорт из Slack», выберите .zip, отметьте канал и нажмите «Импортировать».',
  exampleChannel: '◉ #general · 120 дней',
}
