import type * as en from '../importTrello.js'
import type { Words } from '../../data/words.js'
import { count } from './grammar.js'

export const IMPORT_TRELLO: Words<typeof en.IMPORT_TRELLO> = {
  title: 'Trello 看板导出文件',
  where: '在 Trello 中打开看板菜单 → 分享 → 导出为 JSON，然后在这里选择该文件。文件只在此浏览器中读取。',
  choose: '选择文件',
  reading: '正在读取…',
  notBoard: '这不是 Trello 看板的导出文件。',
  tooBig: '该文件超过 200 MB。',
  tooMany: '该看板的卡片超过 20000 张。',
  board: (cards: number, comments: number) => `${count(cards)} 张卡片，${count(comments)} 条评论`,
  archived: '导入已归档的卡片',
  archivedHint: (n: number) => `${count(n)} 张已归档的卡片会放入名为 Archived 的列表。`,
  loses: '上传的文件会以指向卡片的链接命名。Trello 最近 1000 条操作之前的评论会留在 Trello 中。',
  hint: '看板会成为一个项目，连同它的列表、卡片及编号、标签、日期、检查清单和评论。',
  sending: (n: number, of: number) => `正在导入… ${count(n)} / ${count(of)}`,
  keepOpen: '导入完成前请保持此页面打开。',
}
