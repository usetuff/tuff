import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: '智能体已停止。',
  byWhen: (name: string, when: string) => `${name}，${when}`,
  turnOn: '重新启用智能体',
  stopAll: '停止所有智能体',
  stopAllEllipsis: '停止所有智能体…',
  stopHint: '一次停止此工作区中的所有智能体。',
  stoppedHead: '智能体已停止',
  stoppedHint: '在你重新启用之前，所有智能体都不会工作。',
  ask: '停止所有智能体？',
  going: '正在进行的工作会停止，不会自行恢复。',
  nothingNew: '不会开始新的工作。交给智能体的工作会等到你重新启用它们。',
  schedules: '定时任务会等待。期间错过的运行会被跳过。',
  reading: '智能体、MCP 连接和 API 令牌可以读取，但不能更改任何内容。',
  deleted: '不会删除任何内容。',
  stopping: '正在停止…',
  couldntStop: '无法停止智能体，请重试。',
  couldntTurnOn: '无法启用智能体，请重试。',
}
