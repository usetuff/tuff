import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: '指派給我',
  created: '我建立的',
  subscribed: '追蹤中',
  noneAssigned: '沒有指派給你的任務',
  noneAssignedBody: '任何專案中指派給你的任務都會顯示在這裡。',
  noneCreated: '你還沒有建立任務',
  noneCreatedBody: '你在任何專案中建立的任務都會顯示在這裡。',
  noneSubscribed: '沒有追蹤中的任務',
  noneSubscribedBody: '你建立或留言的任務會自動追蹤，並顯示在這裡。',
  noActivity: '還沒有動態',
  noActivityBody: '你建立、變更、完成或留言的任務會顯示在這裡，最新的在最前面。',
}
