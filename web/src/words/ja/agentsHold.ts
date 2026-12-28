import type * as en from '../agentsHold.js'
import type { Words } from '../../data/words.js'

export const AGENTS_HOLD: Words<typeof en.AGENTS_HOLD> = {
  stopped: 'エージェントは停止中です。',
  byWhen: (name: string, when: string) => `${name}、${when}`,
  turnOn: 'エージェントを再開',
  stopAll: 'すべてのエージェントを停止',
  stopAllEllipsis: 'すべてのエージェントを停止…',
  stopHint: 'このワークスペースのすべてのエージェントを一度に停止します。',
  stoppedHead: 'エージェントは停止中です',
  stoppedHint: '再開するまで、どのエージェントも作業しません。',
  ask: 'すべてのエージェントを停止しますか？',
  going: '進行中の作業は停止します。自動では再開しません。',
  nothingNew: '新しい作業は始まりません。エージェントに任せた作業は、再開するまで待機します。',
  schedules: 'スケジュールは待機します。その間に逃した実行はスキップされます。',
  reading: 'エージェント、MCP接続、APIトークンは読み取りはできますが、何も変更できません。',
  deleted: '削除されるものはありません。',
  stopping: '停止中…',
  couldntStop: 'エージェントを停止できませんでした。もう一度お試しください。',
  couldntTurnOn: 'エージェントを再開できませんでした。もう一度お試しください。',
}
