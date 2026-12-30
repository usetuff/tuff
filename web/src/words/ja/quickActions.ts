import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: 'クイックアクション',
  on: (handle: string) => `クイックアクション · ${handle}`,
  mine: '自分用',
  projects: 'プロジェクト共通',
  none: '「レビューして」「テストを書いて」など、よく送る依頼を保存できます。',
  add: '新しいクイックアクション',
  edit: (name: string) => `${name}を編集`,
  name: '名前',
  text: '依頼の内容',
  agent: 'エージェント',
  noAgent: 'エージェントなし',
  shared: 'プロジェクトの全員で使う',
  send: 'コメントとして送信',
  sent: '送信しました',
  agentGone: 'このアクションのエージェントはこのプロジェクトにいません。',
  tooMany: '保存できるのは20個までです。先に1つ削除してください。',
  failed: 'うまくいきませんでした。もう一度お試しください。',
}
