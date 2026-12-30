import type * as en from '../quickActions.js'
import type { Words } from '../../data/words.js'

export const QUICK: Words<typeof en.QUICK> = {
  quickActions: '快捷操作',
  on: (handle: string) => `快捷操作 · ${handle}`,
  mine: '你的',
  projects: '项目的',
  none: '保存你常发的请求，例如“审查一下”或“写测试”。',
  add: '新建快捷操作',
  edit: (name: string) => `编辑${name}`,
  name: '名称',
  text: '要请求什么',
  agent: '智能体',
  noAgent: '不指定智能体',
  shared: '供项目所有人使用',
  send: '作为评论发送',
  sent: '已发送',
  agentGone: '它的智能体不在此项目中。',
  tooMany: '最多可保存 20 个。请先删除一个。',
  failed: '没有成功。请重试。',
}
