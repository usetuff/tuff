import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: '浏览器无法显示这种图片。请使用 PNG、JPEG、GIF 或 WebP。',
  gifTooBig: '动图最大 2 MB。',
  cantRead: '无法读取这张图片。请换一个文件试试。',
}
