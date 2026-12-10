import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'
import { count, plural } from './grammar.js'

/* Slack has no Ukrainian: its screens and buttons are named as Slack draws
   them, in English, and the sentences around them are Ukrainian. */
export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'У цьому експорті немає каналів.',
  notAnExport: 'Не вдалося прочитати цей файл як експорт Slack. Використайте .zip з Import & export data у Slack.',
  stopped: 'Імпорт зупинився на півдорозі. Повідомлення, що вже надійшли, збережено, але решту сюди додати не вийде.',
  attachedInSlack: (name: string) => `Вкладення в Slack: ${name}`,
  importFromSlack: 'Імпорт зі Slack',
  howTo: 'Як експортувати зі Slack',
  progress: (done: number, of: number, what: 'files' | 'messages') =>
    `${count(done)} з ${count(of)} ${
      what === 'files' ? plural(of, { one: 'файлу', other: 'файлів' }) : plural(of, { one: 'повідомлення', other: 'повідомлень' })
    }`,
  brings: 'Переносить гілки, імена, час і файли.',
  import: 'Імпортувати',
  days: (n: number) => `${count(n)} ${plural(n, { one: 'день', few: 'дні', many: 'днів', other: 'дня' })}`,
  gotIt: 'Зрозуміло',
  freePlan:
    'Стандартний експорт містить лише публічні канали. Для приватних каналів і особистих повідомлень потрібен платний тариф Slack і дозвіл Slack на експорт усіх розмов. На безкоштовному тарифі Slack експорт охоплює повідомлення й файли за останні 90 днів.',
  step1: 'Відкрийте Workspace settings',
  step1Said:
    'У Slack на комп’ютері натисніть Admin на бічній панелі, а потім Workspace settings. Це можуть зробити лише власники й адміністратори робочого простору Slack.',
  home: 'Home',
  dms: 'DMs',
  admin: 'Admin',
  manageMembers: 'Manage members',
  workspaceSettings: 'Workspace settings',
  billing: 'Billing',
  step2: 'Security → Import & export data',
  step2Said: 'Workspace settings відкриється в браузері. Відкрийте вкладку Security і натисніть Import & export data.',
  settings: 'Settings',
  security: 'Security',
  permissions: 'Permissions',
  authentication: 'Authentication',
  importExport: 'Import & export data',
  step3: 'Виберіть дати й натисніть Start Export',
  step3Said:
    'На вкладці Export виберіть проміжок дат або залиште Entire history, а потім натисніть Start Export. Slack створить файл у фоновому режимі.',
  export: 'Export',
  dateRange: 'Export date range: Entire history ▾',
  startExport: 'Start Export',
  step4: 'Скачайте .zip',
  step4Said: 'Коли все буде готово, Slack надішле вам лист. Відкрийте посилання з листа й натисніть Ready for download, щоб зберегти .zip.',
  exportReady: '✉ Your Slack export is ready',
  workspaceExport: 'Workspace export · .zip',
  readyForDownload: 'Ready for download',
  step5: 'Імпортуйте його тут',
  step5Said: 'Поверніться сюди, натисніть «Імпорт зі Slack», виберіть .zip, виберіть канал і натисніть «Імпортувати».',
  exampleChannel: '◉ #general · 120 днів',
}
