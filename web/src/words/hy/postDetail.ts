import type * as en from '../postDetail.js'
import type { Words } from '../../data/words.js'

export const POST_DETAIL: Words<typeof en.POST_DETAIL> = {
  back: 'Վերադառնալ հայտարարություններին',
  subscribe: 'Հետևել',
  subscribed: 'Հետևում եք',
  gone: 'Այս հայտարարությունը հասանելի չէ։ Հնարավոր է՝ այն ջնջվել է կամ գտնվում է նախագծում, որի անդամ չեք։',
  unsaved: 'Չհաջողվեց պահել։ Նորից փորձեք․ Ձեր փոփոխությունները դեռ այստեղ են։',
  more: 'Ավելին',
  linkCopied: 'Հղումը պատճենված է',
  couldNotCopy: 'Չհաջողվեց պատճենել հղումը',
  copyLink: 'Պատճենել հղումը',
  deletePost: 'Ջնջել հայտարարությունը',
  editPost: 'Խմբագրել հայտարարությունը',
  doneEditing: 'Պատրաստ է',
  deleteTheirs: (who: string) => `Ջնջե՞լ հայտարարությունը բոլորի համար (հեղինակ՝ ${who})։ Կարող եք անմիջապես հետարկել։`,
  deleted: (title: string) => `Ջնջված է՝ ${title}`,
  keep: 'Չեղարկել',
  deleteIt: 'Ջնջել',
  asked: (schedule: string) => ` · հարցվում է ${schedule}`,
  whatAbout: 'Ինչի՞ մասին է',
  nothingWritten: 'Դեռ ոչինչ գրված չէ։',
  draft: 'Սևագիր',
  publish: 'Հրապարակել',
  draftOnlyYou: 'Միայն Դուք եք տեսնում այս սևագիրը',
  couldNotPublish: 'Չհաջողվեց հրապարակել։ Նորից փորձեք։',
}
