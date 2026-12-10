import type * as en from '../unconfirmed.js'
import type { Words } from '../../data/words.js'

export const UNCONFIRMED: Words<typeof en.UNCONFIRMED> = {
  title: 'Revisa tus espacios de trabajo',
  body: 'Tu cuenta se unió a estos espacios de trabajo antes de que confirmaras tu correo electrónico. Si no fuiste tú, otra persona usó tu cuenta en ellos, y lo que publicó aparece con tu nombre.',
  hint: 'Únete a los que conozcas. Sal de los demás.',
  join: 'Unirse',
  leave: 'Salir',
  owner: 'Eres el propietario de este espacio de trabajo.',
  couldntSave: 'No se pudo guardar. Inténtalo de nuevo.',
}
