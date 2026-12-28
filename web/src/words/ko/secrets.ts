import type * as en from '../secrets.js'
import type { Words } from '../../data/words.js'

export const SECRETS: Words<typeof en.SECRETS> = {
  inProject: '키로 보여요. 에이전트와 프로젝트의 모든 사람이 보게 돼요.',
  inRoom: '키로 보여요. 에이전트와 이 채팅의 모든 사람이 보게 돼요.',
  removeIt: '빼기',
  sendAnyway: '그래도 보내기',
  keepIt: '그대로 두기',
}
