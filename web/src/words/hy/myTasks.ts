import type * as en from '../myTasks.js'
import type { Words } from '../../data/words.js'

export const MY_TASKS: Words<typeof en.MY_TASKS> = {
  assigned: 'Ինձ',
  created: 'Ստեղծածս',
  subscribed: 'Հետևում եմ',
  noneAssigned: 'Ձեզ նշանակված առաջադրանքներ չկան',
  noneAssignedBody: 'Այստեղ երևում են Ձեզ նշանակված առաջադրանքները բոլոր նախագծերից։',
  noneCreated: 'Դուք դեռ առաջադրանք չեք ստեղծել',
  noneCreatedBody: 'Այստեղ երևում են Ձեր ստեղծած առաջադրանքները բոլոր նախագծերից։',
  noneSubscribed: 'Դուք ոչ մի առաջադրանքի չեք հետևում',
  noneSubscribedBody: 'Դուք հետևում եք այն առաջադրանքներին, որոնք ստեղծում կամ մեկնաբանում եք, և դրանք երևում են այստեղ։',
  noActivity: 'Ակտիվություն դեռ չկա',
  noActivityBody: 'Այստեղ երևում են այն առաջադրանքները, որոնք ստեղծում, փոխում, կատարում կամ մեկնաբանում եք՝ նորից դեպի հին։',
}
