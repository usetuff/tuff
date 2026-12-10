import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: 'Verifique seus espaços de trabalho',
  body: 'Sua conta entrou nestes espaços de trabalho antes de você confirmar seu e-mail. Se não foi você, outra pessoa usou sua conta lá, e o que ela publicou aparece com o seu nome.',
  hint: 'Entre nos que você conhece. Saia dos outros.',
  join: 'Entrar',
  leave: 'Sair',
  owner: 'Este espaço de trabalho é seu.',
  couldntSave: 'Não foi possível salvar. Tente novamente.',
}
