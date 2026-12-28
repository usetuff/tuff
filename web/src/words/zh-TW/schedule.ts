import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: '排程',
  none: '未排程',
  scheduleOf: (what: string) => `${what} 的排程`,
  at: '時間',
  time: '時間',
  hourly: '之後每小時',
  takeOff: '不要定時執行',
  next: (when: string) => `下次執行：${when}`,
  setBy: (name: string) => `由 ${name} 設定`,
  paused: '已暫停。重新設定時間即可再次啟動。',
  stopped: (n: number) => `連續 ${n} 次執行失敗，已停止。重新設定時間即可再次啟動。`,
  checksIn: (name: string) => `${name} 會在下次查看任務時執行這項工作。`,
  setUpRunner: '設定 runner',
  inRepeat: (said: string) => `排程：${said}`,
  runNow: '立即執行',
  runNowOf: (what: string) => `立即執行 ${what}`,
  ran: '已開始，它的代理程式很快就會處理。',
  tooSoon: '它在 15 分鐘內剛執行過，請稍後再試一次。',
  couldntRun: '無法執行，請再試一次。',
  agentPaused: '它的代理程式已在這個任務上暫停。按一下「繼續」讓它接著做。',
  tryRun: '試執行',
  tryRunOf: (what: string) => `試執行 ${what}：代理程式不會變更任何內容，只會說明它要做什麼`,
  tried: '已開始試執行。它的代理程式會說明它要做什麼，不會變更任何內容。',
  cantTry: '目前這裡沒有代理程式能試執行。可能已有代理程式在處理這個任務。',
  couldntTry: '無法開始試執行，請再試一次。',
  scheduledBy: (name: string) => `依排程執行 · 由 ${name} 設定`,
  runNowBy: (name: string) => `由 ${name} 立即執行`,
  tryRunBy: (name: string) => `由 ${name} 試執行`,
  wouldDo: '它要做的事',
  wouldDoSeen: '所有能看到這個任務的人都能閱讀這段內容。',
  trialGaveWay: '已停止：被一次正式執行取代',
  trialUnsupported: '它的 CLI 不支援試執行',
  trialNoToken: '試執行無法取得唯讀存取權',
  missed: '已略過：它的 runner 未連線',
  skipped: '已略過',
  /* *每個工作日 09:00*, *每小時*, *每天，從 08:00 起每 2 小時*. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return '每小時'
      const every = at.hours === 1 ? '每小時' : `每 ${at.hours} 小時`
      return `${at.days}，從 ${at.time} 起${every}`
    }
    return `${at.days} ${at.time}`
  },
}
