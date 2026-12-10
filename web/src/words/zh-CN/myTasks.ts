import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: '分配给我',
  created: '我创建的',
  subscribed: '已关注',
  noneAssigned: '暂无分配给你的任务',
  noneAssignedBody: '任何项目中分配给你的任务都会显示在这里。',
  noneCreated: '你还没有创建任务',
  noneCreatedBody: '你在任何项目中创建的任务都会显示在这里。',
  noneSubscribed: '你还没有关注任务',
  noneSubscribedBody: '你创建或评论的任务会自动关注，并显示在这里。',
  noActivity: '暂无动态',
  noActivityBody: '你创建、更改、完成或评论的任务会显示在这里，最新的在前。',
}
