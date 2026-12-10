import type * as en from '../push.js'
import type { Words } from '../../data/words.js'

export const PUSH: Words<typeof en.PUSH> = {
  unknownSystem: '알 수 없는 시스템',
  aBrowser: '브라우저',
  browserOn: (what: string, where: string) => `${where}의 ${what}`,
  probeTitle: '알림이 켜졌어요',
  probeBody: '테스트 알림이에요.',
}
