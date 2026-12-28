import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: '代理程式已停止。',
  byWhen: (name: string, when: string) => `${name}，${when}`,
  turnOn: '重新啟用代理程式',
  stopAll: '停止所有代理程式',
  stopAllEllipsis: '停止所有代理程式…',
  stopHint: '一次停止這個工作區中的所有代理程式。',
  stoppedHead: '代理程式已停止',
  stoppedHint: '在你重新啟用之前，所有代理程式都不會工作。',
  ask: '停止所有代理程式？',
  going: '正在進行的工作會停止，不會自行繼續。',
  nothingNew: '不會開始新的工作。交給代理程式的工作會等到你重新啟用它們。',
  schedules: '排程會等待。期間錯過的執行會略過。',
  reading: '代理程式、MCP 連結和 API 權杖可以讀取，但無法變更任何內容。',
  deleted: '不會刪除任何內容。',
  stopping: '正在停止…',
  couldntStop: '無法停止代理程式，請再試一次。',
  couldntTurnOn: '無法啟用代理程式，請再試一次。',
}
