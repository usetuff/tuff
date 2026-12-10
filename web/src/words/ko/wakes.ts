import type * as en from '../wakes.js'
import type { Words } from '../../data/words.js'
import { andList, josa } from './grammar.js'

export const WAKES: Words<typeof en.WAKES> = {
  wakes: (names: readonly string[]) =>
    names.length > 3 ? `보내면 에이전트 ${names.length}개가 작업을 시작해요` : `보내면 ${josa(andList(names), '이')} 작업을 시작해요`,
  untold: (names: readonly string[]) =>
    names.length > 3 ? `에이전트 ${names.length}개는 알림을 받지 않아요` : `${josa(andList(names), '은')} 알림을 받지 않아요`,
}
