import type * as en from '../notifyServices.js'
import type { Words } from '../../data/words.js'

export const NOTIFY_SERVICES: Words<typeof en.NOTIFY_SERVICES> = {
  head: 'ほかのアプリ',
  ntfyAbout: 'ntfy.shまたは自分のサーバーから、ntfyアプリで通知を受け取ります。',
  discordAbout: '自分のDiscordチャンネルで通知を受け取ります。',
  setUp: '設定する',
  topicAddress: 'トピックのアドレス',
  topicWhere:
    'ntfyアプリでトピックを購読し、そのアドレスをここに貼り付けてください。推測されにくい名前を選んでください。名前を知っている人は誰でも通知を読めます。',
  token: 'アクセストークン（トピックに必要な場合）',
  sharedLimit:
    'ntfy.shはTuffが送信できるメッセージ数を制限していて、その上限はここの全員で共有します。有料のntfy.shアカウントのトークンを使うと、自分専用の上限になります。',
  willSend: 'デバイスに届くものと同じ通知が届きます。タイトルと、何があったかを伝える1行です。通知を一時停止する時間帯も適用されます。',
  channelSees: 'そのチャンネルにいる人は誰でも読めます。',
  sendingTo: (where: string) => `${where}に送信中`,
  lastSent: (when: string) => `最終送信：${when}`,
  nothingYet: 'まだ何も送信されていません',
  test: 'テストを送信',
  testSent: 'テストを送信しました。届いたか確認してください。',
  failed: '保存できませんでした。接続を確認して、もう一度お試しください。',
  errUnreachable: 'サーバーが応答していません。',
  errPrivate: 'このサーバーはプライベートネットワーク上にあるため、Tuffは送信できません。',
  errNotNtfy: 'このサーバーはntfyとして応答していません。アドレスを確認してください。',
  errBusy: 'サービスに届くメッセージが多すぎます。',
  errMessage: 'サービスが前回の通知を受け付けませんでした。',
  errOther: '前回の通知は届きませんでした。',
  trying: 'Tuffが再試行します。',
  endRefused: '停止しました：ntfyがトピックまたはトークンを拒否しました。もう一度設定してください。',
  endGone: '停止しました：このWebhookはもう存在しません。もう一度設定してください。',
  endUnreachable: '停止しました：3日間何も届きませんでした。もう一度設定してください。',
  endSignedOut: 'デバイスからログアウトしたときにオフになりました。もう一度設定してください。',
  endOther: '停止しました。もう一度設定してください。',
  alsoStops: 'ほかのデバイスからログアウトすると、ntfyとDiscordへの通知の送信も停止します。',
}
