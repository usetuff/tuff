import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: '瀏覽器無法顯示這種圖片。請使用 PNG、JPEG、GIF 或 WebP。',
  gifTooBig: 'GIF 動畫最大 2 MB。',
  cantRead: '無法讀取這張圖片，請改用其他檔案。',
}
