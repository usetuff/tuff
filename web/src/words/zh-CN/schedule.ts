import type * as en from '../schedule.js'
import type { Words } from '../../data/words.js'
import type { TimeWords } from '../schedule.js'

export const SCHEDULE: Words<typeof en.SCHEDULE> = {
  fact: '定时',
  none: '未定时',
  scheduleOf: (what: string) => `${what} 的定时`,
  at: '时间',
  time: '时间',
  hourly: '之后每小时',
  takeOff: '不定时运行',
  next: (when: string) => `下次运行：${when}`,
  setBy: (name: string) => `由 ${name} 设置`,
  paused: '已暂停。重新设置时间即可恢复。',
  stopped: (n: number) => `连续 ${n} 次运行失败，已停止。重新设置时间即可恢复。`,
  checksIn: (name: string) => `${name} 会在下次查看任务时执行。`,
  setUpRunner: '设置 runner',
  inRepeat: (said: string) => `定时：${said}`,
  runNow: '立即运行',
  runNowOf: (what: string) => `立即运行 ${what}`,
  ran: '已开始，它的智能体很快就会处理。',
  tooSoon: '它在 15 分钟内刚运行过，请稍后重试。',
  couldntRun: '无法运行，请重试。',
  agentPaused: '它的智能体在此任务上已暂停。点击“继续”让它接着做。',
  tryRun: '试运行',
  tryRunOf: (what: string) => `试运行 ${what}：智能体不会更改任何内容，只会说明它要做什么`,
  tried: '试运行已开始。它的智能体会说明它要做什么，不会更改任何内容。',
  cantTry: '这里暂时没有智能体能试运行。可能已有智能体在处理此任务。',
  couldntTry: '无法开始试运行，请重试。',
  scheduledBy: (name: string) => `定时运行 · 由 ${name} 设置`,
  runNowBy: (name: string) => `由 ${name} 立即运行`,
  tryRunBy: (name: string) => `由 ${name} 试运行`,
  wouldDo: '它要做的事',
  wouldDoSeen: '能看到此任务的人都能看到这段内容。',
  trialGaveWay: '已停止：一次正式运行取代了它',
  trialUnsupported: '它的 CLI 不支持试运行',
  trialNoToken: '试运行无法获得只读权限',
  missed: '已跳过：它的 runner 未连接',
  skipped: '已跳过',
  /* *每个工作日 09:00*, *每小时*, *每天，从 08:00 起每 2 小时*. */
  said: (at: TimeWords): string => {
    if (at.hours) {
      if (at.daily && at.hours === 1 && at.clock === '00:00') return '每小时'
      const every = at.hours === 1 ? '每小时' : `每 ${at.hours} 小时`
      return `${at.days}，从 ${at.time} 起${every}`
    }
    return `${at.days} ${at.time}`
  },
}
