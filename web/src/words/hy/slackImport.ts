import type * as en from '../slackImport.js'
import type { Words } from '../../data/words.js'

export const SLACK_IMPORT: Words<typeof en.SLACK_IMPORT> = {
  noChannels: 'Այդ արտահանումը ոչ մի ալիք չի պարունակում։',
  notAnExport: 'Չհաջողվեց կարդալ այս ֆայլը որպես Slack-ի արտահանում։ Օգտագործեք Slack-ի Import/Export Data բաժնի .zip ֆայլը։',
  stopped: 'Ներմուծումը կանգ առավ կիսատ։ Հասած հաղորդագրությունները պահպանվում են, բայց մնացածն այստեղ չի կարող ավելացվել։',
  attachedInSlack: (name: string) => `Կցված է Slack-ում՝ ${name}`,
  importFromSlack: 'Ներմուծել Slack-ից',
  howTo: 'Ինչպես արտահանել Slack-ից',
  progress: (done: number, of: number, what: 'files' | 'messages') =>
    `${done}՝ ${of} ${what === 'files' ? 'ֆայլից' : 'հաղորդագրությունից'}`,
  brings: 'Ներմուծում է շղթաները, անունները, ժամերը և ֆայլերը։',
  import: 'Ներմուծել',
  days: (n: number) => `${n} օր`,
  gotIt: 'Հասկանալի է',
  freePlan:
    'Ստանդարտ արտահանումը ներառում է միայն բաց ալիքները։ Փակ ալիքների և անձնական հաղորդագրությունների համար պետք է Slack-ի վճարովի պլան և Slack-ի թույլտվությունը՝ բոլոր զրույցներն արտահանելու համար։ Slack-ի անվճար պլանով արտահանումը ներառում է վերջին 90 օրվա հաղորդագրություններն ու ֆայլերը։',
  step1: 'Բացեք աշխատանքային տարածքի կարգավորումները',
  step1Said:
    'Slack-ում, համակարգչից, սեղմեք Admin կողագոտում, ապա Workspace settings։ Դա կարող են անել միայն Slack-ի աշխատանքային տարածքի սեփականատերերն ու ադմինիստրատորները։',
  home: 'Home',
  dms: 'DMs',
  admin: 'Admin',
  manageMembers: 'Manage members',
  workspaceSettings: 'Workspace settings',
  billing: 'Billing',
  step2: 'Security → Import/Export Data',
  step2Said: 'Աշխատանքային տարածքի կարգավորումները բացվում են Ձեր դիտարկիչում։ Բացեք Security ներդիրը և սեղմեք Import/Export Data։',
  settings: 'Settings',
  security: 'Security',
  permissions: 'Permissions',
  authentication: 'Authentication',
  importExport: 'Import/Export Data',
  step3: 'Ընտրեք ամսաթվերը և սեղմեք Start Export',
  step3Said:
    'Export ներդիրում ընտրեք ամսաթվերի միջակայք կամ թողեք Entire history, և սեղմեք Start Export։ Slack-ը ստեղծում է ֆայլը հետին պլանում։',
  export: 'Export',
  dateRange: 'Export date range: Entire history ▾',
  startExport: 'Start Export',
  step4: 'Ներբեռնեք .zip ֆայլը',
  step4Said: 'Slack-ը Ձեզ նամակ է ուղարկում, երբ այն պատրաստ է։ Բացեք նամակի հղումը և սեղմեք Ready for download՝ .zip ֆայլը պահելու համար։',
  exportReady: '✉ Your Slack export is ready',
  workspaceExport: 'Workspace export · .zip',
  readyForDownload: 'Ready for download',
  step5: 'Ներմուծեք այն այստեղ',
  step5Said: 'Վերադառնալով այստեղ՝ սեղմեք «Ներմուծել Slack-ից», ընտրեք .zip ֆայլը, ընտրեք ալիքը և սեղմեք «Ներմուծել»։',
  exampleChannel: '◉ #general · 120 օր',
}
