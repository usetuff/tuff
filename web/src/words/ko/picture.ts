import type * as en from '../picture.js'
import type { Words } from '../../data/words.js'

export const PICTURE: Words<typeof en.PICTURE> = {
  cantShow: '브라우저에서 표시할 수 없는 이미지 형식이에요. PNG, JPEG, GIF 또는 WebP를 사용하세요.',
  gifTooBig: '움직이는 GIF는 최대 2MB까지 올릴 수 있어요.',
  cantRead: '이미지를 읽지 못했어요. 다른 파일로 시도해 보세요.',
}
