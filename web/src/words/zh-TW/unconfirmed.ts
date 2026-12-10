import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: '檢查你的工作區',
  body: '你的帳號在你確認電子郵件之前就加入了這些工作區。如果那不是你，就是有人用你的帳號加入了，他們發布的內容會顯示你的名字。',
  hint: '加入你認識的工作區，離開其他的。',
  join: '加入',
  leave: '離開',
  owner: '你是這個工作區的擁有者。',
  couldntSave: '無法儲存，請再試一次。',
}
